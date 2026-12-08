import {
  createDeterministicEmbeddingProvider,
  type EmbeddingProvider,
  type SourceListingEntry,
  type SourceProvider,
} from '@caeher/knowledge-graph-contracts';
import {
  createKnowledgeGraph,
  type KnowledgeGraph,
} from '@caeher/knowledge-graph';
import { createDictionaryEntityProvider } from '@caeher/knowledge-graph-provider-entities';
import {
  createMarkdownDocumentParserProvider,
  createPlainTextDocumentParserProvider,
} from '@caeher/knowledge-graph-provider-parser-markdown';
import {
  createLlmRelationshipProvider,
  createStructuralRelationshipProvider,
} from '@caeher/knowledge-graph-provider-relationships';
import { createFilesystemSourceProvider } from '@caeher/knowledge-graph-provider-source-filesystem';

import { CORPUS_ROOT, NOTES_AND_DOCUMENTS_GLOBS } from './corpus-paths.js';
import { CORPUS_ENTITY_DICTIONARY } from './dictionary.js';
import { createCorpusRecordedLlmProvider } from './recorded-corpus-llm.js';

export const REFERENCE_WORKSPACE = 'e2e-reference';

export function rejectNetworkFetch(): never {
  throw new Error('e2e suite must run without network');
}

export function createFilesystemSource(
  rootDirectory = CORPUS_ROOT,
  name = 'filesystem',
): SourceProvider {
  return createFilesystemSourceProvider({
    rootDirectory,
    include: [...NOTES_AND_DOCUMENTS_GLOBS],
    name,
    respectGitignore: false,
  });
}

export function withListingFailure(
  inner: SourceProvider,
  budget: { failAfter?: number | undefined },
): SourceProvider {
  return {
    ...inner,
    async *list(ctx) {
      let yielded = 0;
      for await (const entry of inner.list(ctx)) {
        if (budget.failAfter !== undefined && yielded >= budget.failAfter) {
          throw new Error('partial listing failure');
        }
        yield entry;
        yielded += 1;
      }
    },
  };
}

export function withReadFailure(
  inner: SourceProvider,
  failOn: (entry: SourceListingEntry) => boolean,
): SourceProvider {
  return {
    ...inner,
    async read(entry, ctx) {
      if (failOn(entry)) {
        throw new Error(`partial read failure: ${entry.uri}`);
      }
      return inner.read(entry, ctx);
    },
  };
}

export function createReferenceGraph(options?: {
  readonly workspace?: string | undefined;
  readonly source?: SourceProvider | undefined;
}): KnowledgeGraph {
  const workspace = options?.workspace ?? REFERENCE_WORKSPACE;
  const parser = createMarkdownDocumentParserProvider();
  const plain = createPlainTextDocumentParserProvider();
  const entities = createDictionaryEntityProvider({
    entries: CORPUS_ENTITY_DICTIONARY,
  });
  const structural = createStructuralRelationshipProvider({
    workspaceId: workspace,
  });
  const llmRelationships = createLlmRelationshipProvider({
    llm: createCorpusRecordedLlmProvider(),
  });
  const source = options?.source ?? createFilesystemSource();

  return createKnowledgeGraph({
    workspace,
    pipeline: { preset: 'notes', minEntityConfidence: 0 },
    providers: {
      source,
      parser: [
        { kind: 'parser', name: parser.name, provider: parser },
        { kind: 'parser', name: plain.name, provider: plain },
      ],
      entity: entities,
      relationship: [
        {
          kind: 'relationship',
          name: structural.name,
          provider: structural,
        },
        {
          kind: 'relationship',
          name: llmRelationships.name,
          provider: llmRelationships,
        },
      ],
    },
  });
}

export async function ingestAndBuild(
  graph: KnowledgeGraph,
  sourceName = 'filesystem',
) {
  await graph.initialize();
  const ingest = await graph.ingest({ source: sourceName });
  const build = await graph.build({ preset: 'notes' });
  return { ingest, build, snapshot: await graph.snapshot() };
}

/** Temas locales para resolución semántica del corpus, sin modelo remoto. */
export function createCorpusTopicEmbedding(): EmbeddingProvider {
  const topics = [
    /planeta|órbita|orbita|\bsol\b/g,
    /element|metal|liquid|hg|químico/g,
    /javascript|scripting|browsers|servers/g,
    /react|interfaces/g,
    /vue|progressive|framework/g,
    /\bjava\b|compiled|virtual machine/g,
  ];
  const space = {
    model: 'e2e-topics',
    dimensions: topics.length + 1,
    normalization: 'none' as const,
  };
  return {
    ...createDeterministicEmbeddingProvider({ space }),
    embed: async ({ items }) => ({
      vectors: items.map(({ text }) => [
        ...topics.map((topic) =>
          Math.min(1, text.toLowerCase().match(topic)?.length ?? 0),
        ),
        0.1,
      ]),
      model: space.model,
    }),
  };
}
