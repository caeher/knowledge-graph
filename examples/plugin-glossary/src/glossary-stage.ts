import type {
  DocumentChunk,
  RelationshipMention,
} from '@caeher/knowledge-graph-contracts';
import {
  deriveNodeId,
  type NodeInput,
} from '@caeher/knowledge-graph-graph-model';
import {
  asAnyStageDefinition,
  defineStage,
} from '@caeher/knowledge-graph-pipeline';

/** `**Término**: definición`, una por línea. */
const DEFINITION = /^\*\*(?<term>[^*\n]+)\*\*:[ \t]*(?<definition>\S.*)$/gmu;

interface GlossaryInput {
  readonly [key: string]: unknown;
  readonly source?: string;
  readonly chunk?: {
    readonly chunking: { readonly chunks: readonly DocumentChunk[] };
  };
}

/** Busca definiciones en cada documento. `build()` guarda los nodos y menciones que devuelve. */
export const glossaryStage = asAnyStageDefinition(
  defineStage({
    id: 'glossary',
    version: '1',
    scope: 'document',
    dependsOn: ['chunk'],
    async run(ctx, { source = '', chunk }: GlossaryInput, item) {
      const documentId = item!.documentId;
      const chunks = chunk?.chunking.chunks ?? [];
      const nodes: NodeInput[] = [];
      const mentions: RelationshipMention[] = [];
      for (const match of source.matchAll(DEFINITION)) {
        const label = match.groups!['term']!.trim();
        const textRange = {
          start: match.index,
          end: match.index + match[0].length,
        };
        const id = await deriveNodeId({
          workspaceId: ctx.workspace.root,
          type: 'term',
          canonicalKey: label,
        });
        nodes.push({
          id,
          type: 'term',
          label,
          properties: { definition: match.groups!['definition']!.trim() },
          provenance: [{ origin: 'extracted', documentId, textRange }],
        });
        mentions.push({
          source: documentId,
          target: id,
          type: 'DEFINES_TERM',
          confidence: 1,
          origin: 'extracted',
          provider: 'glossary',
          method: 'pattern',
          documentId,
          chunkId:
            chunks.find(
              ({ range }) =>
                range.start <= textRange.start && textRange.start < range.end,
            )?.id ?? documentId,
          textRange,
        });
      }
      return { nodes, mentions };
    },
  }),
);
