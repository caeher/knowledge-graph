import {
  createDeterministicEmbeddingProvider,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import { createKnowledgeGraph } from '@caeher/knowledge-graph';
import { createMarkdownDocumentParserProvider } from '@caeher/knowledge-graph-provider-parser-markdown';

const DOCUMENTS = {
  gatos: 'Los gatos duermen casi todo el día.',
  perros: 'Los perros necesitan pasear.',
  peces: 'Los peces viven en el agua.',
} as const;

/** Construye un grafo pequeño y busca en él; no sabe qué base de datos usa. */
export async function buildAndSearch(
  vectors: VectorStorageProvider,
  text: string,
  workspace = 'animales',
): Promise<string[]> {
  const embedding = createDeterministicEmbeddingProvider({
    space: { model: 'demo', dimensions: 32, normalization: 'l2' },
  });
  await using graph = createKnowledgeGraph({
    workspace,
    providers: {
      vectors,
      parser: createMarkdownDocumentParserProvider(),
      embedding,
    },
  });
  for (const [id, content] of Object.entries(DOCUMENTS)) {
    await graph.ingest({ id, type: 'markdown', content });
  }
  const { status, pipeline } = await graph.build();
  if (status !== 'completed') {
    throw new Error(pipeline.errors.map(({ message }) => message).join('\n'));
  }
  // El hash de prueba distingue query de document: reutilizamos el mismo rol
  // para reconocer textos idénticos sin un modelo semántico ni acceso a red.
  const { vectors: queryVectors } = await embedding.embed(
    { items: [{ text, kind: 'document' }] },
    graph.createProcessingContext(),
  );
  const { nodes } = await graph
    .query()
    .semantic(queryVectors[0]!)
    .limit(3)
    .execute();
  return nodes.map(({ content }) => content ?? '');
}
