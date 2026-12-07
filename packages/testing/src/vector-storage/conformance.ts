import {
  KnowledgeGraphConfigurationError,
  KnowledgeGraphUnsupportedCapabilityError,
  KnowledgeGraphValidationError,
  supports,
  vectorSimilarityScore,
  type ProcessingContext,
  type VectorCollectionSpec,
  type VectorStorageProvider,
} from '@knowledge-graph/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createTestProcessingContext } from '../processing-context.js';

export interface VectorStorageConformanceFactory {
  create(): VectorStorageProvider | Promise<VectorStorageProvider>;
  createProcessingContext?:
    ((workspaceRoot: string) => ProcessingContext) | undefined;
  dispose?: ((provider: VectorStorageProvider) => Promise<void>) | undefined;
}

export interface DefineVectorStorageConformanceSuiteOptions {
  readonly factory: VectorStorageConformanceFactory;
  readonly suiteName?: string | undefined;
}

const DEFAULT_COLLECTION_SPEC: VectorCollectionSpec = {
  name: 'conformance',
  vectorSpace: {
    model: 'test-embed',
    dimensions: 3,
    metric: 'cosine',
    normalization: 'none',
  },
};

/**
 * Registra la suite de conformidad de {@link VectorStorageProvider} en el archivo de prueba
 * que la invoca. Pensada para reutilización en implementaciones reales y en dobles de prueba.
 */
export function defineVectorStorageConformanceSuite(
  options: DefineVectorStorageConformanceSuiteOptions,
): void {
  const suiteName =
    options.suiteName ?? 'VectorStorageProvider conformance suite';
  const createCtx =
    options.factory.createProcessingContext ?? createTestProcessingContext;

  describe(suiteName, () => {
    let provider: VectorStorageProvider;
    let workspaceA: ProcessingContext;
    let workspaceB: ProcessingContext;

    beforeEach(async () => {
      provider = await options.factory.create();
      workspaceA = createCtx(`ws-a-${crypto.randomUUID()}`);
      workspaceB = createCtx(`ws-b-${crypto.randomUUID()}`);
      await provider.ensureCollection(DEFAULT_COLLECTION_SPEC, workspaceA);
      await provider.ensureCollection(DEFAULT_COLLECTION_SPEC, workspaceB);
    });

    afterEach(async () => {
      await options.factory.dispose?.(provider);
    });

    it('aisla colecciones entre espacios de trabajo', async () => {
      await provider.upsert(
        DEFAULT_COLLECTION_SPEC.name,
        [
          {
            id: 'v-isolation',
            vector: [1, 0, 0],
            metadata: { group: 'a' },
          },
        ],
        workspaceA,
      );
      const [missing] = await provider.get(
        DEFAULT_COLLECTION_SPEC.name,
        ['v-isolation'],
        workspaceB,
      );
      expect(missing).toBeUndefined();
      expect(
        await provider.count(
          DEFAULT_COLLECTION_SPEC.name,
          undefined,
          workspaceB,
        ),
      ).toBe(0);
      expect(
        await provider.count(
          DEFAULT_COLLECTION_SPEC.name,
          undefined,
          workspaceA,
        ),
      ).toBe(1);
    });

    it('rechaza dimensiones distintas a las de la colección al insertar', async () => {
      await expect(
        provider.upsert(
          DEFAULT_COLLECTION_SPEC.name,
          [{ id: 'bad-dim', vector: [1, 0] }],
          workspaceA,
        ),
      ).rejects.toBeInstanceOf(KnowledgeGraphValidationError);
    });

    it('falla al reabrir una colección con otro espacio vectorial', async () => {
      await expect(
        provider.ensureCollection(
          {
            ...DEFAULT_COLLECTION_SPEC,
            vectorSpace: {
              ...DEFAULT_COLLECTION_SPEC.vectorSpace,
              metric: 'dot',
            },
          },
          workspaceA,
        ),
      ).rejects.toBeInstanceOf(KnowledgeGraphConfigurationError);
    });

    it('ordena resultados por score descendente y respeta minScore', async () => {
      await provider.upsert(
        DEFAULT_COLLECTION_SPEC.name,
        [
          { id: 'near', vector: [0.99, 0.1, 0], metadata: { rank: 1 } },
          { id: 'far', vector: [0, 1, 0], metadata: { rank: 2 } },
          { id: 'mid', vector: [0.7, 0.7, 0], metadata: { rank: 3 } },
        ],
        workspaceA,
      );
      const queryVector = [1, 0, 0];
      const matches = await provider.query(
        DEFAULT_COLLECTION_SPEC.name,
        { vector: queryVector, limit: 10 },
        workspaceA,
      );
      expect(matches.length).toBeGreaterThanOrEqual(2);
      for (let index = 1; index < matches.length; index += 1) {
        expect(matches[index - 1]!.score).toBeGreaterThanOrEqual(
          matches[index]!.score,
        );
      }
      const thresholded = await provider.query(
        DEFAULT_COLLECTION_SPEC.name,
        {
          vector: queryVector,
          limit: 10,
          minScore: matches[0]!.score - 0.01,
        },
        workspaceA,
      );
      expect(thresholded.every((match) => match.id !== 'far')).toBe(true);
    });

    it('expone scores equivalentes al contrato para la métrica de la colección', async () => {
      await provider.upsert(
        DEFAULT_COLLECTION_SPEC.name,
        [{ id: 'score-ref', vector: [0.6, 0.8, 0], metadata: {} }],
        workspaceA,
      );
      const queryVector = [1, 0, 0];
      const [match] = await provider.query(
        DEFAULT_COLLECTION_SPEC.name,
        { vector: queryVector, limit: 1 },
        workspaceA,
      );
      const expected = vectorSimilarityScore(
        DEFAULT_COLLECTION_SPEC.vectorSpace.metric,
        queryVector,
        [0.6, 0.8, 0],
      );
      expect(match?.score).toBeCloseTo(expected, 5);
    });

    it('aplica filtros portables sobre metadatos en query y deleteByFilter', async () => {
      await provider.upsert(
        DEFAULT_COLLECTION_SPEC.name,
        [
          {
            id: 'keep',
            vector: [1, 0, 0],
            metadata: { tier: 'gold', value: 2 },
          },
          {
            id: 'drop',
            vector: [0, 1, 0],
            metadata: { tier: 'silver', value: 9 },
          },
        ],
        workspaceA,
      );
      const filtered = await provider.query(
        DEFAULT_COLLECTION_SPEC.name,
        {
          vector: [1, 0, 0],
          limit: 10,
          filter: {
            op: 'eq',
            field: { path: 'tier' },
            value: 'gold',
          },
        },
        workspaceA,
      );
      expect(filtered.map((match) => match.id)).toEqual(['keep']);

      await provider.deleteByFilter(
        DEFAULT_COLLECTION_SPEC.name,
        {
          op: 'eq',
          field: { path: 'tier' },
          value: 'gold',
        },
        workspaceA,
      );
      expect(
        await provider.count(
          DEFAULT_COLLECTION_SPEC.name,
          undefined,
          workspaceA,
        ),
      ).toBe(1);
      const [remaining] = await provider.get(
        DEFAULT_COLLECTION_SPEC.name,
        ['drop'],
        workspaceA,
      );
      expect(remaining?.id).toBe('drop');
    });

    it('no exige recuperar el vector idéntico bit a bit tras normalización', async () => {
      await provider.dropCollection(DEFAULT_COLLECTION_SPEC.name, workspaceA);
      await provider.ensureCollection(
        {
          name: DEFAULT_COLLECTION_SPEC.name,
          vectorSpace: {
            ...DEFAULT_COLLECTION_SPEC.vectorSpace,
            normalization: 'unit',
          },
        },
        workspaceA,
      );
      const input = [3, 4, 0];
      await provider.upsert(
        DEFAULT_COLLECTION_SPEC.name,
        [{ id: 'norm', vector: input, metadata: {} }],
        workspaceA,
      );
      const [stored] = await provider.get(
        DEFAULT_COLLECTION_SPEC.name,
        ['norm'],
        workspaceA,
      );
      expect(stored?.vector).toBeDefined();
      expect(stored?.vector).not.toEqual(input);
      const length = Math.sqrt(
        stored!.vector.reduce((sum, value) => sum + value * value, 0),
      );
      expect(length).toBeCloseTo(1, 5);
    });

    it('pagina listados de forma estable por cursor', async () => {
      await provider.upsert(
        DEFAULT_COLLECTION_SPEC.name,
        [
          { id: 'v-0', vector: [1, 0, 0], metadata: {} },
          { id: 'v-1', vector: [0, 1, 0], metadata: {} },
          { id: 'v-2', vector: [0, 0, 1], metadata: {} },
        ],
        workspaceA,
      );
      const first = await provider.list(
        DEFAULT_COLLECTION_SPEC.name,
        { limit: 2 },
        workspaceA,
      );
      expect(first.items).toHaveLength(2);
      expect(first.nextCursor).toBeDefined();
      const second = await provider.list(
        DEFAULT_COLLECTION_SPEC.name,
        { limit: 2, cursor: first.nextCursor },
        workspaceA,
      );
      const ids = [...first.items, ...second.items].map((record) => record.id);
      expect(new Set(ids).size).toBe(3);
      expect(ids).toEqual([...ids].sort((a, b) => a.localeCompare(b)));
    });

    describe('filtros y capacidades declaradas', () => {
      it('rechaza operadores de filtro no declarados sin ignorarlos', async () => {
        if (
          provider.vectorStorageLimits?.supportedFilterOperators.includes('gt')
        ) {
          return;
        }
        await expect(
          provider.query(
            DEFAULT_COLLECTION_SPEC.name,
            {
              vector: [1, 0, 0],
              limit: 1,
              filter: {
                op: 'gt',
                field: { path: 'value' },
                value: 1,
              },
            },
            workspaceA,
          ),
        ).rejects.toBeInstanceOf(KnowledgeGraphUnsupportedCapabilityError);
      });
    });

    describe('capacidad strong-consistency', () => {
      it('lee tus propias escrituras inmediatamente', async () => {
        if (!supports(provider, 'strong-consistency')) {
          return;
        }
        await provider.upsert(
          DEFAULT_COLLECTION_SPEC.name,
          [{ id: 'v-ryw', vector: [1, 0, 0], metadata: {} }],
          workspaceA,
        );
        expect(
          await provider.count(
            DEFAULT_COLLECTION_SPEC.name,
            undefined,
            workspaceA,
          ),
        ).toBe(1);
        const [record] = await provider.get(
          DEFAULT_COLLECTION_SPEC.name,
          ['v-ryw'],
          workspaceA,
        );
        expect(record?.id).toBe('v-ryw');
      });
    });
  });
}
