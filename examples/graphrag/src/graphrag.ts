import { createDeterministicEmbeddingProvider } from '@caeher/knowledge-graph-contracts';
import {
  createKnowledgeGraph,
  type KnowledgeGraph,
} from '@caeher/knowledge-graph';
import { createChunkingProvider } from '@caeher/knowledge-graph-provider-chunking';
import { createDictionaryEntityProvider } from '@caeher/knowledge-graph-provider-entities';
import { createMarkdownDocumentParserProvider } from '@caeher/knowledge-graph-provider-parser-markdown';
import { createRetrievalProvider } from '@caeher/knowledge-graph-provider-retrieval';

export const DOCUMENTS = {
  mercurio:
    '# Mercurio\n\nMercurio es el planeta más cercano al Sol. Su año dura 88 días.',
  venus:
    '# Venus\n\nVenus es el planeta más caliente por el efecto de su atmósfera.',
  sol: '# Sol\n\nEl Sol es la estrella del sistema solar.',
} as const;

export async function createPlanetsGraph(): Promise<KnowledgeGraph> {
  const graph = createKnowledgeGraph({
    providers: {
      parser: createMarkdownDocumentParserProvider(),
      chunking: createChunkingProvider({ maxTokens: 64 }),
      embedding: createDeterministicEmbeddingProvider({
        space: { model: 'demo', dimensions: 32, normalization: 'l2' },
      }),
      entity: createDictionaryEntityProvider({
        entries: ['Mercurio', 'Venus', 'Sol'].map((canonical) => ({
          canonical,
          type: 'concept',
          terms: [canonical],
        })),
      }),
      retrieval: createRetrievalProvider(),
    },
  });
  for (const [id, content] of Object.entries(DOCUMENTS)) {
    await graph.ingest({ id, type: 'markdown', content });
  }
  const { status, pipeline } = await graph.build();
  if (status !== 'completed') {
    throw new Error(pipeline.errors.map(({ message }) => message).join('\n'));
  }
  return graph;
}

/** Instrucciones para el modelo, con las fuentes numeradas para que pueda citarlas. */
export async function createPrompt(
  graph: KnowledgeGraph,
  question: string,
): Promise<string> {
  const { chunks } = await graph.retrieve(question, { tokenBudget: 200 });
  const sources = chunks.map(
    ({ citation, text }, index) =>
      `[${String(index + 1)}] (${citation.documentId}) ${text}`,
  );
  return [
    'Responde solo con estas fuentes y cita su número.',
    ...sources,
    `Pregunta: ${question}`,
  ].join('\n\n');
}
