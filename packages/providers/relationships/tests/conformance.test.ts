import type {
  ExtractRelationshipsInput,
  ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import { createMarkdownDocumentParserProvider } from '@caeher/knowledge-graph-provider-parser-markdown';
import { createInMemoryVectorStorage } from '@caeher/knowledge-graph-storage-memory';
import {
  createMockLlmProvider,
  createTestProcessingContext,
} from '@caeher/knowledge-graph-testing';
import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import {
  createCompositeRelationshipProvider,
  createCooccurrenceRelationshipProvider,
  createLlmRelationshipProvider,
  createRulesRelationshipProvider,
  createSemanticSimilarityRelationshipProvider,
  createStructuralRelationshipProvider,
} from '../src/index.js';

const vault = createTestProcessingContext('vault');
const text = 'Ada uses Graph.';
const input: ExtractRelationshipsInput = {
  documentId: 'doc',
  chunkId: 'a',
  text,
  chunkRange: { start: 0, end: text.length },
  entities: ['Ada', 'Graph'].map((label) => ({
    id: label,
    label,
    textRange: {
      start: text.indexOf(label),
      end: text.indexOf(label) + label.length,
    },
  })),
};

const rules = () =>
  createRulesRelationshipProvider({
    rules: [
      {
        kind: 'declarative',
        definition: {
          id: 'uses',
          type: 'USES',
          pattern: String.raw`(\w+) uses (\w+)`,
          sourceCapture: 1,
          targetCapture: 2,
        },
      },
    ],
  });
const cooccurrence = () => createCooccurrenceRelationshipProvider();

testProvider('relationship', rules, { name: 'reglas', input });
testProvider('relationship', cooccurrence, { name: 'coaparición' });
testProvider(
  'relationship',
  () =>
    createCompositeRelationshipProvider({
      providers: [rules(), cooccurrence()],
    }),
  { name: 'compuesto', input },
);
testProvider(
  'relationship',
  () =>
    createLlmRelationshipProvider({
      llm: createMockLlmProvider({
        structured: () => ({
          relationships: [
            {
              source: 'Ada',
              target: 'Graph',
              type: 'USES',
              quote: text,
              asserted: true,
            },
          ],
        }),
      }),
    }),
  { name: 'modelo de lenguaje', input },
);

const note = '# Nota\n\n## Parte\n\nTexto con #etiqueta y [[Nota]].';
const { document: parsed } = await createMarkdownDocumentParserProvider().parse(
  { content: note, mimeType: 'text/markdown' },
  vault,
);
testProvider('relationship', () => createStructuralRelationshipProvider(), {
  name: 'estructura',
  input: {
    documentId: 'doc',
    chunkId: 'chunk',
    text: note,
    chunkRange: { start: 0, end: note.length },
    parsed,
  },
});

testProvider(
  'relationship',
  async () => {
    const storage = createInMemoryVectorStorage();
    await storage.ensureCollection(
      {
        name: 'chunks',
        vectorSpace: {
          model: 'prueba',
          dimensions: 2,
          metric: 'cosine',
          normalization: 'none',
        },
      },
      vault,
    );
    await storage.upsert(
      'chunks',
      [
        { id: 'a', vector: [1, 0], metadata: { documentId: 'doc' } },
        { id: 'b', vector: [0.9, 0.1], metadata: { documentId: 'otro' } },
      ],
      vault,
    );
    // Los vectores están en un solo espacio de trabajo; el kit usa uno nuevo por regla.
    const inVault = (ctx: ProcessingContext): ProcessingContext => ({
      ...ctx,
      workspace: vault.workspace,
    });
    return createSemanticSimilarityRelationshipProvider({
      collection: 'chunks',
      vectorStorage: {
        ...storage,
        get: (collection, ids, ctx) =>
          storage.get(collection, ids, inVault(ctx)),
        query: (collection, query, ctx) =>
          storage.query(collection, query, inVault(ctx)),
      },
    });
  },
  { name: 'similitud semántica', input },
);
