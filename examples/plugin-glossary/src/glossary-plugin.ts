import type {
  GraphNode,
  GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';
import { definePlugin } from '@caeher/knowledge-graph-plugin-system';

import { createAcronymKeywordProvider } from './acronym-keywords.js';
import { glossaryStage } from './glossary-stage.js';

const isTerm = ({ type }: GraphNode): boolean => type === 'term';
const definitionOf = ({ properties }: GraphNode): string =>
  String(properties['definition']);

export interface GlossaryOptions {
  /** Longitud máxima de un término. Por defecto 60. */
  readonly maxTermLength?: number;
  /** Se llama con cada término nuevo. */
  readonly onTerm?: (label: string) => void;
}

/** Plugin de ejemplo: usa todos los puntos de extensión. */
export function createGlossaryPlugin({
  maxTermLength = 60,
  onTerm,
}: GlossaryOptions = {}) {
  return definePlugin({
    name: 'glossary',
    version: '1.0.0',
    core: '^0.0.0',

    providers: [
      {
        kind: 'keyword',
        name: 'acronyms',
        provider: createAcronymKeywordProvider(),
      },
    ],

    nodeTypes: [
      {
        type: 'term',
        validateProperties({ definition }) {
          if (typeof definition !== 'string' || definition === '') {
            throw new TypeError('A term needs a definition.');
          }
        },
      },
    ],
    edgeTypes: [
      { type: 'DEFINES_TERM', directed: true, allowedTargetTypes: ['term'] },
    ],
    validators: [
      {
        name: 'term-length',
        validateNode({ type, label }) {
          if (type === 'term' && label.length > maxTermLength) {
            throw new RangeError(
              `"${label}" exceeds ${String(maxTermLength)} characters.`,
            );
          }
        },
      },
    ],

    stages: [glossaryStage],

    listeners: {
      'node:created': ({ node }) => {
        if (isTerm(node)) {
          onTerm?.(node.label);
        }
      },
    },

    algorithms: {
      /** Documentos que mencionan cada término, de más a menos. */
      termUsage(
        snapshot: GraphSnapshot,
        options?: { readonly limit?: number },
      ) {
        const documents = snapshot.nodes.filter(
          ({ type }) => type === 'document',
        );
        return snapshot.nodes
          .filter(isTerm)
          .map(({ label }) => ({
            term: label,
            documents: documents.filter(({ content }) =>
              content?.toLowerCase().includes(label.toLowerCase()),
            ).length,
          }))
          .sort(
            (a, b) => b.documents - a.documents || (a.term < b.term ? -1 : 1),
          )
          .slice(0, options?.limit);
      },
    },

    query: {
      /** Encadenable: limita la consulta a los términos. */
      terms: (query) => query.nodes({ types: ['term'] }),
      /** Termina la consulta con un valor propio. */
      async definitionOf(query, term: string) {
        const node = await query
          .nodes({ types: ['term'] })
          .where({ label: term })
          .first();
        return node === undefined ? undefined : definitionOf(node);
      },
    },

    serializers: {
      glossary: {
        mediaType: 'text/markdown',
        export: ({ nodes }) =>
          nodes
            .filter(isTerm)
            .map((node) => `**${node.label}**: ${definitionOf(node)}`)
            .sort()
            .join('\n'),
      },
    },
  });
}
