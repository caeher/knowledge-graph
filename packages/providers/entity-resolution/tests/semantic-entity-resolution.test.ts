import {
  createDeterministicEmbeddingProvider,
  createRecordedLlmProvider,
  type EmbeddingProvider,
  type LlmProvider,
  type ProcessingContext,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import { createInMemoryVectorStorage } from '@caeher/knowledge-graph-storage-memory';
import { describe, expect, it, vi } from 'vitest';

import {
  createSemanticEntityResolutionProvider,
  ENTITY_RESOLUTION_SEMANTIC_EVALUATION_PAIRS,
  measureEntityResolutionEvaluation,
  type CreateSemanticEntityResolutionProviderOptions,
  type EntityResolutionDecision,
  type EntityResolutionMention,
} from '../src/index.js';

const noop = () => undefined;
const ctx: ProcessingContext = {
  executionId: 'e',
  workspace: { root: 'w' },
  signal: new AbortController().signal,
  logger: { debug: noop, info: noop, warn: noop, error: noop },
};

/** Temas con los que se simula un modelo: cada dimensión cuenta sus palabras. */
const TOPICS = [
  /planeta|órbita|orbita|\bsol\b|cráter/g,
  /químico|metal|líquido/g,
  /interfaces|virtual dom/g,
  /reactividad|progresiva/g,
  /aplicaciones web|interfaces de usuario/g,
  /lenguaje|scripting|programar/g,
  /navegadores|la web|interactivo/g,
  /contenedores|clúster/g,
  /\bsql\b|base de datos/g,
  /bytecode/g,
];

/** Comprueba la combinación de señales; no mide la calidad de un modelo real. */
function createTopicEmbedding(): EmbeddingProvider {
  const space = {
    model: 'topics',
    dimensions: TOPICS.length + 1,
    normalization: 'none' as const,
  };
  return {
    ...createDeterministicEmbeddingProvider({ space }),
    embed: async ({ items }) => ({
      vectors: items.map(({ text }) => [
        ...TOPICS.map((topic) =>
          Math.min(1, text.toLowerCase().match(topic)?.length ?? 0),
        ),
        0.1,
      ]),
      model: space.model,
    }),
  };
}

const create = (
  options: Partial<CreateSemanticEntityResolutionProviderOptions> = {},
) =>
  createSemanticEntityResolutionProvider({
    embedding: createTopicEmbedding(),
    vectorStorage: createInMemoryVectorStorage(),
    ...options,
  });

const mention = (
  mentionId: string,
  surface: string,
  context: string,
): EntityResolutionMention => ({
  mentionId,
  surface,
  type: 'concept',
  context,
});
const PLANET = mention('planet', 'Mercurio', 'El planeta más próximo al Sol.');
const ELEMENT = mention('element', 'mercurio', 'Un metal líquido.');
const K8S = mention('k8s', 'K8s', 'Un clúster de contenedores.');
const KUBERNETES = mention('kube', 'Kubernetes', 'Contenedores en un clúster.');

const llmAnswering = (decision: string): LlmProvider =>
  createRecordedLlmProvider({
    queue: [
      {
        structured: {
          rawText: JSON.stringify({ decision }),
          parsed: { decision },
          usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
          finishReason: 'stop',
        },
      },
    ],
  });

describe('resolución semántica', () => {
  it('cumple la precisión y cobertura del conjunto etiquetado', async () => {
    const decisions = new Map<string, EntityResolutionDecision>();
    for (const {
      label,
      left,
      right,
    } of ENTITY_RESOLUTION_SEMANTIC_EVALUATION_PAIRS) {
      const result = await create().resolveMentions([left, right], ctx);
      decisions.set(
        label,
        result.clusters.length === 1
          ? 'merge'
          : result.pendingReview.length > 0
            ? 'review'
            : 'separate',
      );
    }
    expect(Object.fromEntries(decisions)).toEqual(
      Object.fromEntries(
        ENTITY_RESOLUTION_SEMANTIC_EVALUATION_PAIRS.map((pair) => [
          pair.label,
          pair.expected,
        ]),
      ),
    );
    expect(
      measureEntityResolutionEvaluation({
        pairs: ENTITY_RESOLUTION_SEMANTIC_EVALUATION_PAIRS,
        predict: (pair) => decisions.get(pair.label)!,
      }),
    ).toMatchObject({ accuracy: 1, precision: 1, coverage: 1 });
  });

  it('la precisión penaliza las fusiones incorrectas', () => {
    const metrics = measureEntityResolutionEvaluation({
      pairs: ENTITY_RESOLUTION_SEMANTIC_EVALUATION_PAIRS,
      predict: () => 'merge',
    });
    expect(metrics.coverage).toBe(1);
    expect(metrics.precision).toBe(
      metrics.mergeExpected /
        ENTITY_RESOLUTION_SEMANTIC_EVALUATION_PAIRS.length,
    );
  });

  it('separa homónimos aunque una mención ambigua los conecte', async () => {
    const { clusters } = await create().resolveMentions(
      [ELEMENT, mention('unknown', 'Mercurio', ''), PLANET],
      ctx,
    );
    expect(clusters).toHaveLength(2);
    expect(clusters.flatMap((cluster) => cluster.mentionIds).sort()).toEqual([
      'element',
      'planet',
      'unknown',
    ]);
    expect(
      clusters.some(
        ({ mentionIds }) =>
          mentionIds!.includes('planet') && mentionIds!.includes('element'),
      ),
    ).toBe(false);
  });

  it('ni con vectores idénticos fusiona nombres que no se parecen', async () => {
    const result = await create({
      signalWeights: { exact: 0, fuzzy: 0, semantic: 1 },
    }).resolveMentions(
      [mention('r', 'React', 'interfaces'), mention('v', 'Vue', 'interfaces')],
      ctx,
    );
    expect(result.clusters).toHaveLength(2);
  });

  it('funciona sin filtros y sin dejar vectores', async () => {
    const storage = createInMemoryVectorStorage({
      capabilities: ['exact-search'],
    });
    const query = vi.spyOn(storage, 'query');
    const result = await create({
      vectorStorage: storage,
      collectionName: 'c',
    }).resolveMentions([K8S, KUBERNETES], ctx);
    expect(result.pendingReview).toHaveLength(1);
    expect(query.mock.calls.every(([, input]) => !('filter' in input))).toBe(
      true,
    );
    expect(
      await (storage as VectorStorageProvider).count('c', undefined, ctx),
    ).toBe(0);
  });
});

describe('verificación con LLM', () => {
  const resolve = (llm: LlmProvider) =>
    create({ llm, llmVerification: { enabled: true } }).resolveMentions(
      [K8S, KUBERNETES],
      ctx,
    );

  it.each([
    ['merge', 1, 0],
    ['separate', 2, 0],
    ['review', 2, 1],
    ['otra cosa', 2, 1],
  ])('aplica la respuesta %s', async (decision, clusters, pending) => {
    const result = await resolve(llmAnswering(decision));
    expect(result.clusters).toHaveLength(clusters);
    expect(result.pendingReview).toHaveLength(pending);
  });

  it('envía el contexto y tolera fallos del proveedor', async () => {
    const fail = vi.fn<(input: unknown) => Promise<never>>(() =>
      Promise.reject(new Error('caído')),
    );
    const llm = {
      ...llmAnswering('merge'),
      generate: fail,
      generateStructured: fail,
    } as unknown as LlmProvider;
    const result = await resolve(llm);
    expect(result.pendingReview).toHaveLength(1);
    expect(JSON.stringify(fail.mock.calls[0]![0])).toContain(K8S.context);
  });

  it('no consulta los pares claros', async () => {
    const llm = llmAnswering('merge');
    const result = await create({
      llm,
      llmVerification: { enabled: true },
    }).resolveMentions([PLANET, ELEMENT], ctx);
    expect(result.clusters).toHaveLength(2);
  });
});
