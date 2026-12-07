import {
  createDeterministicEmbeddingProvider,
  deriveEmbeddingCollectionName,
  toVectorCollectionVectorSpace,
  type ProcessingContext,
} from '@knowledge-graph/contracts';
import {
  normalizeEdgeInput,
  normalizeNodeInput,
} from '@knowledge-graph/graph-model';
import {
  createGraphQueryEngine,
  createStorageGraphQuerySource,
} from '@knowledge-graph/query-engine';
import {
  createInMemoryGraphStorage,
  createInMemoryVectorStorage,
} from '@knowledge-graph/storage-memory';

function localContext(workspace: string): ProcessingContext {
  return {
    signal: new AbortController().signal,
    workspace: { root: workspace },
    executionId: 'local-graphrag',
    logger: {
      debug() {},
      info() {},
      warn() {},
      error() {},
    },
  };
}

import { createGraphRag, type GraphRag } from './graph-rag.js';
import type { RetrievalReranker, RetrievalResult } from './retrieval-types.js';

const SPACE = {
  model: 'local-graphrag',
  dimensions: 8,
  normalization: 'unit' as const,
};

const TENANT = 'acme';
const SECRET_TENANT = 'other';

export interface LocalGraphRag extends GraphRag {
  readonly workspace: string;
}

/**
 * Ejemplo ejecutable de GraphRAG con providers locales (memoria + embeddings
 * deterministas). No genera la respuesta final: entrega contexto citables.
 */
export async function createLocalGraphRag(
  workspace = `graphrag-${crypto.randomUUID()}`,
  reranker?: RetrievalReranker,
): Promise<LocalGraphRag> {
  const ctx = localContext(workspace);
  const storage = createInMemoryGraphStorage();
  const vectors = createInMemoryVectorStorage();
  const embedding = createDeterministicEmbeddingProvider({ space: SPACE });
  const collection = deriveEmbeddingCollectionName(SPACE);
  await vectors.ensureCollection(
    { name: collection, vectorSpace: toVectorCollectionVectorSpace(SPACE) },
    ctx,
  );

  const publicRange = { start: 0, end: 92 };
  const fusionRange = { start: 93, end: 190 };
  const secretRange = { start: 0, end: 40 };

  await storage.upsertNodes(
    [
      normalizeNodeInput({
        id: 'doc-graphrag',
        type: 'document',
        label: 'GraphRAG notes',
        metadata: { tenant: TENANT },
        provenance: [
          {
            origin: 'explicit',
            documentId: 'doc-graphrag',
            textRange: publicRange,
          },
        ],
      }),
      normalizeNodeInput({
        id: 'chunk-intro',
        type: 'chunk',
        label: 'intro',
        content:
          'GraphRAG combina un grafo de conocimiento con recuperacion vectorial para citar fuentes.',
        metadata: { tenant: TENANT, documentId: 'doc-graphrag' },
        provenance: [
          {
            origin: 'extracted',
            documentId: 'doc-graphrag',
            chunkId: 'chunk-intro',
            textRange: publicRange,
          },
        ],
      }),
      normalizeNodeInput({
        id: 'chunk-fusion',
        type: 'chunk',
        label: 'fusion',
        content:
          'La fusion por rango reciproco evita mezclar puntuaciones de escalas distintas.',
        metadata: { tenant: TENANT, documentId: 'doc-graphrag' },
        provenance: [
          {
            origin: 'extracted',
            documentId: 'doc-graphrag',
            chunkId: 'chunk-fusion',
            textRange: fusionRange,
          },
        ],
      }),
      normalizeNodeInput({
        id: 'chunk-secret',
        type: 'chunk',
        label: 'secret',
        content: 'Credenciales internas del otro espacio.',
        metadata: { tenant: SECRET_TENANT, documentId: 'doc-secret' },
        provenance: [
          {
            origin: 'extracted',
            documentId: 'doc-secret',
            chunkId: 'chunk-secret',
            textRange: secretRange,
          },
        ],
      }),
      normalizeNodeInput({
        id: 'ent-graphrag',
        type: 'concept',
        label: 'GraphRAG',
        metadata: { tenant: TENANT },
        provenance: [
          {
            origin: 'extracted',
            documentId: 'doc-graphrag',
            chunkId: 'chunk-intro',
            textRange: { start: 0, end: 8 },
          },
        ],
      }),
      normalizeNodeInput({
        id: 'ent-rrf',
        type: 'concept',
        label: 'rango reciproco',
        metadata: { tenant: TENANT },
        provenance: [
          {
            origin: 'extracted',
            documentId: 'doc-graphrag',
            chunkId: 'chunk-fusion',
            textRange: { start: 10, end: 26 },
          },
        ],
      }),
      normalizeNodeInput({
        id: 'ent-secret',
        type: 'concept',
        label: 'secreto filtrado',
        metadata: { tenant: SECRET_TENANT },
      }),
    ],
    ctx,
  );

  await storage.upsertEdges(
    [
      normalizeEdgeInput({
        id: 'e-doc-intro',
        source: 'doc-graphrag',
        target: 'chunk-intro',
        type: 'HAS_CHUNK',
        metadata: { tenant: TENANT },
        provenance: [
          {
            origin: 'structural',
            documentId: 'doc-graphrag',
            chunkId: 'chunk-intro',
            textRange: publicRange,
          },
        ],
      }),
      normalizeEdgeInput({
        id: 'e-intro-entity',
        source: 'chunk-intro',
        target: 'ent-graphrag',
        type: 'MENTIONS',
        metadata: { tenant: TENANT },
        provenance: [
          {
            origin: 'extracted',
            documentId: 'doc-graphrag',
            chunkId: 'chunk-intro',
            textRange: { start: 0, end: 8 },
          },
        ],
      }),
      normalizeEdgeInput({
        id: 'e-fusion-rrf',
        source: 'chunk-fusion',
        target: 'ent-rrf',
        type: 'MENTIONS',
        metadata: { tenant: TENANT },
        provenance: [
          {
            origin: 'extracted',
            documentId: 'doc-graphrag',
            chunkId: 'chunk-fusion',
            textRange: { start: 10, end: 26 },
          },
        ],
      }),
      normalizeEdgeInput({
        id: 'e-graphrag-rrf',
        source: 'ent-graphrag',
        target: 'ent-rrf',
        type: 'USES',
        metadata: { tenant: TENANT },
      }),
      normalizeEdgeInput({
        id: 'e-graphrag-secret',
        source: 'ent-graphrag',
        target: 'ent-secret',
        type: 'LEAKS_TO',
        metadata: { tenant: SECRET_TENANT },
      }),
    ],
    ctx,
  );

  const intro = await embedding.embed(
    {
      items: [
        {
          text: 'GraphRAG combina un grafo de conocimiento con recuperacion vectorial para citar fuentes.',
          kind: 'document',
        },
      ],
    },
    ctx,
  );
  const fusion = await embedding.embed(
    {
      items: [
        {
          text: 'La fusion por rango reciproco evita mezclar puntuaciones de escalas distintas.',
          kind: 'document',
        },
      ],
    },
    ctx,
  );
  const secret = await embedding.embed(
    {
      items: [
        { text: 'Credenciales internas del otro espacio.', kind: 'document' },
      ],
    },
    ctx,
  );

  await vectors.upsert(
    collection,
    [
      {
        id: 'v-intro',
        vector: intro.vectors[0]!,
        metadata: {
          nodeId: 'chunk-intro',
          tenant: TENANT,
          documentId: 'doc-graphrag',
        },
      },
      {
        id: 'v-fusion',
        vector: fusion.vectors[0]!,
        metadata: {
          nodeId: 'chunk-fusion',
          tenant: TENANT,
          documentId: 'doc-graphrag',
        },
      },
      {
        id: 'v-secret',
        vector: secret.vectors[0]!,
        metadata: {
          nodeId: 'chunk-secret',
          tenant: SECRET_TENANT,
          documentId: 'doc-secret',
        },
      },
    ],
    ctx,
  );

  const engine = createGraphQueryEngine(
    createStorageGraphQuerySource({ storage, ctx }),
    {
      semantic: { storage: vectors, embedding, ctx },
    },
  );
  const graph = createGraphRag({
    engine,
    ctx,
    access: { workspace, metadata: { tenant: TENANT } },
    ...(reranker === undefined ? {} : { reranker }),
  });
  return { ...graph, workspace };
}

export async function runLocalGraphRagExample(
  question = 'Como cita GraphRAG las fuentes con fusion de rangos?',
): Promise<RetrievalResult> {
  const graph = await createLocalGraphRag();
  return graph.retrieve(question, { tokenBudget: 256, mode: 'hybrid' });
}
