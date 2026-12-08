import {
  createDeterministicEmbeddingProvider,
  type CacheProvider,
  type GraphStorageProvider,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import {
  createKnowledgeGraph,
  type KnowledgeGraph,
} from '@caeher/knowledge-graph';
import {
  serializeCanonicalJson,
  type JsonValue,
} from '@caeher/knowledge-graph-graph-model';
import { createDictionaryEntityProvider } from '@caeher/knowledge-graph-provider-entities';
import { createMarkdownDocumentParserProvider } from '@caeher/knowledge-graph-provider-parser-markdown';
import { createStructuralRelationshipProvider } from '@caeher/knowledge-graph-provider-relationships';

const DOCUMENTS = {
  mercurio:
    '# Mercurio\n\nMercurio orbita el Sol. Ver [[venus]].\n\n## Órbita\n\nDura 88 días.',
  venus: '# Venus\n\nVenus orbita el Sol y sigue a [[mercurio]]. #planeta',
  sol: '# Sol\n\nEstrella con ñ, "comillas" y \'apóstrofos\'.',
} as const;

export interface CompatGraph {
  readonly graph: KnowledgeGraph;
  embeddingCalls(): number;
}

export function createCompatGraph(options: {
  readonly workspace: string;
  readonly storage: GraphStorageProvider;
  readonly vectors: VectorStorageProvider;
  readonly cache: CacheProvider;
}): CompatGraph {
  let calls = 0;
  const { workspace, storage, vectors, cache } = options;
  const graph = createKnowledgeGraph({
    workspace,
    pipeline: { preset: 'notes', minEntityConfidence: 0 },
    providers: {
      storage,
      vectors,
      cache,
      embedding: createDeterministicEmbeddingProvider({
        space: { model: 'compat', dimensions: 16, normalization: 'l2' },
        onEmbedCall: () => {
          calls += 1;
        },
      }),
      parser: createMarkdownDocumentParserProvider(),
      entity: createDictionaryEntityProvider({
        entries: [
          { canonical: 'Mercurio', type: 'concept', terms: ['Mercurio'] },
          { canonical: 'Venus', type: 'concept', terms: ['Venus'] },
          { canonical: 'Sol', type: 'concept', terms: ['Sol'] },
        ],
      }),
      relationship: createStructuralRelationshipProvider({
        workspaceId: workspace,
      }),
    },
  });
  return { graph, embeddingCalls: () => calls };
}

export async function ingestDocuments(graph: KnowledgeGraph): Promise<void> {
  for (const [id, content] of Object.entries(DOCUMENTS)) {
    await graph.ingest({ id, type: 'markdown', title: id, content });
  }
}

/** Construye, edita a mano, actualiza un documento y deshace una transacción. */
export async function runScenario(graph: KnowledgeGraph): Promise<void> {
  await ingestDocuments(graph);
  await graph.build();
  await graph.nodes.add({
    id: 'manual',
    type: 'concept',
    label: 'Añadido a mano',
    properties: { anidado: { lista: [1, 2.5, null, true] } },
  });
  await graph.nodes.add({ id: 'temporal', type: 'concept', label: 'Temporal' });
  await graph.edges.add({
    source: 'manual',
    target: 'temporal',
    type: 'RELATED_TO',
  });
  await graph.nodes.remove('temporal');
  await graph.ingest({
    id: 'venus',
    type: 'markdown',
    title: 'venus',
    content: '# Venus\n\nVenus ya no enlaza a nadie.',
  });
  await graph.build();
}

const VOLATILE_KEYS = new Set(['createdAt', 'updatedAt', 'extractedAt']);

function withoutVolatile(value: unknown): JsonValue {
  return JSON.parse(
    JSON.stringify(value, (key, item: unknown) =>
      VOLATILE_KEYS.has(key) ? undefined : item,
    ),
  ) as JsonValue;
}

/** Contenido del grafo sin fechas ni orden, para comparar entre motores. */
export async function graphContent(graph: KnowledgeGraph): Promise<{
  readonly nodes: readonly string[];
  readonly edges: readonly string[];
}> {
  const { nodes, edges } = await graph.snapshot();
  const content = (items: readonly unknown[]): string[] =>
    items.map((item) => serializeCanonicalJson(withoutVolatile(item))).sort();
  return { nodes: content(nodes), edges: content(edges) };
}

export async function searchIds(
  graph: KnowledgeGraph,
  text: string,
): Promise<readonly string[]> {
  const ctx = graph.createProcessingContext();
  const embedding = createDeterministicEmbeddingProvider({
    space: { model: 'compat', dimensions: 16, normalization: 'l2' },
  });
  const { vectors } = await embedding.embed(
    { items: [{ text, kind: 'document' }] },
    ctx,
  );
  const storage = graph.requireProvider(
    'vector-storage',
  ) as VectorStorageProvider;
  const matches = await storage.query(
    await graph.vectors.resolveActiveCollection(),
    { vector: vectors[0] ?? [], limit: 3 },
    ctx,
  );
  return matches.map((match) => match.id);
}
