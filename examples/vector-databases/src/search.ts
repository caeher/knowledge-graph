import {
  createDeterministicEmbeddingProvider,
  type VectorStorageProvider,
} from '@knowledge-graph/contracts';
import { createKnowledgeGraph } from '@knowledge-graph/core';
import { createMarkdownDocumentParserProvider } from '@knowledge-graph/provider-parser-markdown';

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
  await using graph = createKnowledgeGraph({
    workspace,
    providers: {
      vectors,
      parser: createMarkdownDocumentParserProvider(),
      // Sin red: solo reconoce textos idénticos. Cámbialo por un modelo real.
      embedding: createDeterministicEmbeddingProvider({
        space: { model: 'demo', dimensions: 32, normalization: 'l2' },
      }),
    },
  });
  for (const [id, content] of Object.entries(DOCUMENTS)) {
    await graph.ingest({ id, type: 'markdown', content });
  }
  const { status, pipeline } = await graph.build();
  if (status !== 'completed') {
    throw new Error(pipeline.errors.map(({ message }) => message).join('\n'));
  }
  const { nodes } = await graph.query().semantic(text).limit(3).execute();
  return nodes.map(({ content }) => content ?? '');
}
