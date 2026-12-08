import 'server-only';

import type { Provider, ProviderKind } from '@caeher/knowledge-graph-contracts';
import {
  createKnowledgeGraph,
  type GraphBuildProgress,
  type KnowledgeGraph,
  type KnowledgeGraphHealthReport,
} from '@caeher/knowledge-graph';
import { createAnalyticsProvider } from '@caeher/knowledge-graph-provider-analytics';
import { createChunkingProvider } from '@caeher/knowledge-graph-provider-chunking';
import { createCommunityProvider } from '@caeher/knowledge-graph-provider-communities';
import {
  createLlmEntityProvider,
  createRulesEntityProvider,
} from '@caeher/knowledge-graph-provider-entities';
import { createDocxDocumentParserProvider } from '@caeher/knowledge-graph-provider-parser-docx';
import { createHtmlDocumentParserProvider } from '@caeher/knowledge-graph-provider-parser-html';
import {
  createMarkdownDocumentParserProvider,
  createPlainTextDocumentParserProvider,
} from '@caeher/knowledge-graph-provider-parser-markdown';
import { createPdfDocumentParserProvider } from '@caeher/knowledge-graph-provider-parser-pdf';
import {
  createCooccurrenceRelationshipProvider,
  createLlmRelationshipProvider,
  createStructuralRelationshipProvider,
} from '@caeher/knowledge-graph-provider-relationships';
import { createRetrievalProvider } from '@caeher/knowledge-graph-provider-retrieval';

import type { PlaygroundConfig, UploadedDocument } from '@/lib/api-types';

import { createConfiguredProviders, DEFAULT_CONFIG } from './catalog';

const WORKSPACE = 'playground';

/** Nombres propios dentro de una frase: «con Howard Aiken», pero no «Trabajó». */
const PROPER_NAME =
  /(?<=[\p{Ll},:]\s)\p{Lu}\p{L}+(?:\s(?:von\s|de\s)?\p{Lu}\p{L}*)*/u.source;

interface Session {
  readonly graph: KnowledgeGraph;
  readonly config: PlaygroundConfig;
}

// Next.js recarga los módulos al editar; el grafo debe sobrevivir.
const shared = globalThis as typeof globalThis & {
  __playground?: { session: Promise<Session>; queue: Promise<unknown> };
};

const register = <K extends ProviderKind>(
  kind: K,
  providers: readonly Provider<K>[],
) => providers.map((provider) => ({ kind, name: provider.name, provider }));

export async function openGraph(
  config: PlaygroundConfig,
): Promise<KnowledgeGraph> {
  const { graphStorage, vectorStorage, embedding, llm } =
    await createConfiguredProviders(config);
  const graph = createKnowledgeGraph({
    workspace: WORKSPACE,
    pipeline: { preset: 'notes' },
    providers: {
      ...(graphStorage === undefined ? {} : { storage: graphStorage }),
      ...(vectorStorage === undefined ? {} : { vectors: vectorStorage }),
      ...(embedding === undefined ? {} : { embedding }),
      ...(llm === undefined ? {} : { llm }),
      parser: register('parser', [
        createMarkdownDocumentParserProvider(),
        createPlainTextDocumentParserProvider(),
        createHtmlDocumentParserProvider(),
        createPdfDocumentParserProvider(),
        createDocxDocumentParserProvider(),
      ]),
      chunking: createChunkingProvider(),
      entity:
        llm === undefined
          ? createRulesEntityProvider({
              rules: [
                {
                  id: 'proper-name',
                  type: 'concept',
                  pattern: PROPER_NAME,
                  flags: 'gu',
                  confidence: 0.6,
                },
              ],
            })
          : createLlmEntityProvider({ llm }),
      relationship: register('relationship', [
        createStructuralRelationshipProvider({ workspaceId: WORKSPACE }),
        llm === undefined
          ? createCooccurrenceRelationshipProvider()
          : createLlmRelationshipProvider({ llm }),
      ]),
      community: createCommunityProvider(),
      analytics: createAnalyticsProvider(),
      retrieval: createRetrievalProvider(),
    },
  });
  try {
    await graph.initialize();
    return graph;
  } catch (error) {
    await graph.dispose().catch(() => undefined);
    throw error;
  }
}

function state() {
  shared.__playground ??= {
    session: openGraph(DEFAULT_CONFIG).then((graph) => ({
      graph,
      config: DEFAULT_CONFIG,
    })),
    queue: Promise.resolve(),
  };
  return shared.__playground;
}

export const getSession = (): Promise<Session> => state().session;

/** Las escrituras van de una en una: una importación no se mezcla con una edición. */
export function exclusive<T>(
  run: (session: Session) => Promise<T>,
): Promise<T> {
  const current = state();
  const result = current.queue.then(async () => run(await current.session));
  current.queue = result.catch(() => undefined);
  return result;
}

/** Comunidades y centralidad, que dan color y tamaño a los nodos. */
export async function refreshInsights(graph: KnowledgeGraph): Promise<void> {
  await graph.detectCommunities({ seed: 1 });
  await graph.analyze({
    metrics: [{ algorithm: 'pagerank' }, { algorithm: 'degree' }],
  });
}

/**
 * Cambia de providers solo si los nuevos responden; si no, sigue la configuración anterior.
 */
export function applyConfig(
  config: PlaygroundConfig,
  copyData: boolean,
): Promise<KnowledgeGraphHealthReport> {
  return exclusive(async (previous) => {
    const graph = await openGraph(config);
    let health: KnowledgeGraphHealthReport;
    try {
      health = await graph.healthCheck();
      if (health.ok && copyData) {
        const { body } = await previous.graph.export({ format: 'json' });
        await graph.import(body, { format: 'json', mode: 'merge' });
      }
    } catch (error) {
      await graph.dispose().catch(() => undefined);
      throw error;
    }
    const retired = health.ok ? previous.graph : graph;
    if (health.ok) {
      state().session = Promise.resolve({ graph, config });
    }
    await retired.dispose().catch(() => undefined);
    return health;
  });
}

export async function ingestDocuments(
  graph: KnowledgeGraph,
  documents: readonly UploadedDocument[],
  onProgress: (progress: GraphBuildProgress) => void,
  signal: AbortSignal,
) {
  const ingest = await graph.ingest(
    documents.map(({ name, mimeType, content, encoding }) => ({
      content,
      mimeType,
      // Los enlaces entre notas usan el título, no el nombre del archivo.
      title: name.replace(/\.(?:md|markdown|txt|html?|pdf|docx)$/i, ''),
      origin: { uri: `playground:${name}`, relativePath: name },
      ...(encoding === undefined ? {} : { encoding }),
    })),
    { signal },
  );
  const build = await graph.build({ onProgress, signal });
  await refreshInsights(graph);
  return { ingest, build };
}
