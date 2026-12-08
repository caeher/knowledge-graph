import {
  KnowledgeGraphConfigurationError,
  KnowledgeGraphUnsupportedCapabilityError,
  KnowledgeGraphValidationError,
  matchesVectorStorageFilter,
  vectorSimilarityScore,
  type VectorCollectionSpec,
  type VectorFilter,
  type VectorFilterLeafOperator,
  type VectorRecord,
} from '@caeher/knowledge-graph-contracts';

import { expect } from '../expect.js';
import {
  requires,
  rule,
  skip,
  type KindSpec,
  type RuleSession,
} from '../rule.js';

const DEFAULT_COLLECTION_SPEC: VectorCollectionSpec = {
  name: 'conformance',
  vectorSpace: {
    model: 'test-embed',
    dimensions: 3,
    metric: 'cosine',
    normalization: 'none',
  },
};

const FILTER_RECORDS: readonly VectorRecord[] = [
  {
    id: 'r-text',
    vector: [1, 0, 0],
    metadata: { kind: 'note', value: 1, nested: { level: 2, tag: 'a' } },
  },
  {
    id: 'r-types',
    vector: [0, 1, 0],
    metadata: { kind: '1', value: '1', flag: true, empty: null },
  },
  {
    id: 'r-number',
    vector: [0, 0, 1],
    metadata: { kind: 1, value: 2.5, flag: false, nested: { level: 9 } },
  },
  { id: 'r-list', vector: [1, 1, 0], metadata: { kind: ['note'], value: -3 } },
  { id: 'r-empty', vector: [0, 1, 1] },
];

const field = (path: string) => ({ path });

const FILTER_CASES: Readonly<
  Record<VectorFilterLeafOperator, readonly VectorFilter[]>
> = {
  eq: [
    { op: 'eq', field: field('kind'), value: 'note' },
    { op: 'eq', field: field('kind'), value: 1 },
    { op: 'eq', field: field('flag'), value: false },
    { op: 'eq', field: field('empty'), value: null },
    { op: 'eq', field: field('nested.level'), value: 2 },
    { op: 'eq', field: field("it's; a $1 path"), value: 'x' },
  ],
  ne: [
    { op: 'ne', field: field('kind'), value: 'note' },
    { op: 'ne', field: field('empty'), value: null },
    { op: 'ne', field: field('nested.tag'), value: 'a' },
  ],
  in: [
    { op: 'in', field: field('kind'), values: ['note', 1] },
    { op: 'in', field: field('flag'), values: [true, null] },
    { op: 'in', field: field('kind'), values: [] },
  ],
  gt: [{ op: 'gt', field: field('value'), value: 1 }],
  gte: [{ op: 'gte', field: field('value'), value: 1 }],
  lt: [{ op: 'lt', field: field('nested.level'), value: 9 }],
  lte: [{ op: 'lte', field: field('value'), value: 2.5 }],
  exists: [
    { op: 'exists', field: field('empty') },
    { op: 'exists', field: field('nested') },
    { op: 'exists', field: field('nested.tag') },
  ],
};

async function prepare({
  provider,
  workspaceA,
  workspaceB,
}: RuleSession<'vector-storage'>): Promise<void> {
  await provider.ensureCollection(DEFAULT_COLLECTION_SPEC, workspaceA);
  await provider.ensureCollection(DEFAULT_COLLECTION_SPEC, workspaceB);
}

export const vectorStorageSpec: KindSpec<'vector-storage'> = {
  operation: async ({ provider }, ctx) => {
    await provider.ensureCollection(DEFAULT_COLLECTION_SPEC, ctx);
    return provider.count(DEFAULT_COLLECTION_SPEC.name, undefined, ctx);
  },
  rules: [
    rule(
      'workspace-isolation',
      'aisla colecciones entre espacios de trabajo',
      async (session) => {
        const { provider, workspaceA, workspaceB } = session;
        await prepare(session);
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
      },
    ),
    rule(
      'dimension-mismatch',
      'rechaza dimensiones distintas a las de la colección al insertar',
      async (session) => {
        const { provider, workspaceA } = session;
        await prepare(session);
        await expect(
          provider.upsert(
            DEFAULT_COLLECTION_SPEC.name,
            [{ id: 'bad-dim', vector: [1, 0] }],
            workspaceA,
          ),
        ).rejects.toBeInstanceOf(KnowledgeGraphValidationError);
      },
    ),
    rule(
      'collection-conflict',
      'falla al reabrir una colección con otro espacio vectorial',
      async (session) => {
        const { provider, workspaceA } = session;
        await prepare(session);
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
      },
    ),
    rule(
      'score-order',
      'ordena resultados por score descendente y respeta minScore',
      async (session) => {
        const { provider, workspaceA } = session;
        await prepare(session);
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
      },
    ),
    rule(
      'score-metric',
      'expone scores equivalentes al contrato para la métrica de la colección',
      async (session) => {
        const { provider, workspaceA } = session;
        await prepare(session);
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
        expect(match?.score).toBeCloseTo(
          expected,
          session.options.numericPrecision ?? 5,
        );
      },
    ),
    rule(
      'filters',
      'aplica filtros portables sobre metadatos en query y deleteByFilter',
      async (session) => {
        const { provider, workspaceA } = session;
        await prepare(session);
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
      },
    ),
    rule(
      'unit-normalization',
      'no exige recuperar el vector idéntico bit a bit tras normalización',
      async (session) => {
        const { provider, workspaceA } = session;
        await prepare(session);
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
        const length = Math.sqrt(
          stored!.vector.reduce((sum, value) => sum + value * value, 0),
        );
        expect(length).toBeCloseTo(1, session.options.numericPrecision ?? 5);
      },
    ),
    rule(
      'stable-pagination',
      'pagina listados de forma estable por cursor',
      async (session) => {
        const { provider, workspaceA } = session;
        await prepare(session);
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
        const ids = [...first.items, ...second.items].map(
          (record) => record.id,
        );
        expect(new Set(ids).size).toBe(3);
        expect(second.nextCursor).toBeUndefined();
        const whole = await provider.list(
          DEFAULT_COLLECTION_SPEC.name,
          { limit: 10 },
          workspaceA,
        );
        expect(whole.items.map((record) => record.id)).toEqual(ids);
      },
    ),
    rule(
      'all-metrics',
      'devuelve los mismos scores que el contrato en todas sus métricas',
      async (session) => {
        const { provider, workspaceA } = session;
        await prepare(session);
        const candidates = [
          { id: 'm-a', vector: [0.6, 0.8, 0] },
          { id: 'm-b', vector: [-2, 0.5, 1] },
          { id: 'm-c', vector: [3, 1, -1] },
        ];
        const queryVector = [1, 2, 0.5];
        for (const metric of provider.vectorStorageLimits?.supportedMetrics ??
          []) {
          const name = `conformance-${metric}`;
          await provider.ensureCollection(
            {
              name,
              vectorSpace: { ...DEFAULT_COLLECTION_SPEC.vectorSpace, metric },
            },
            workspaceA,
          );
          await provider.upsert(name, candidates, workspaceA);
          const matches = await provider.query(
            name,
            { vector: queryVector, limit: 10 },
            workspaceA,
          );
          const expected = candidates
            .map(({ id, vector }) => ({
              id,
              score: vectorSimilarityScore(metric, queryVector, vector),
            }))
            .sort((left, right) => right.score - left.score);
          expect(
            matches.map((match) => match.id),
            `orden con la métrica ${metric}`,
          ).toEqual(expected.map((match) => match.id));
          for (const [index, match] of matches.entries()) {
            expect(match.score, `score con la métrica ${metric}`).toBeCloseTo(
              expected[index]!.score,
              session.options.numericPrecision ?? 4,
            );
          }
        }
      },
    ),
    rule(
      'metadata-fidelity',
      'recupera los metadatos anidados con su estructura original',
      async (session) => {
        const { provider, workspaceA } = session;
        await prepare(session);
        const metadata = {
          text: 'ñ',
          list: [1, 'dos', { tres: [3] }, []],
          nested: { deep: { value: null, flag: false }, empty: {} },
          'dotted.key': 'x',
        };
        await provider.upsert(
          DEFAULT_COLLECTION_SPEC.name,
          [{ id: 'nested', vector: [1, 0, 0], metadata }],
          workspaceA,
        );
        const [stored] = await provider.get(
          DEFAULT_COLLECTION_SPEC.name,
          ['nested'],
          workspaceA,
        );
        expect(stored?.metadata).toEqual(metadata);
        const [match] = await provider.query(
          DEFAULT_COLLECTION_SPEC.name,
          { vector: [1, 0, 0], limit: 1 },
          workspaceA,
        );
        expect(match?.metadata).toEqual(metadata);
      },
    ),
    rule(
      'replace-metadata',
      'sustituye los metadatos completos al repetir un id',
      async (session) => {
        const { provider, workspaceA } = session;
        await prepare(session);
        const name = DEFAULT_COLLECTION_SPEC.name;
        await provider.upsert(
          name,
          [{ id: 'same', vector: [1, 0, 0], metadata: { old: 1, kept: 1 } }],
          workspaceA,
        );
        await provider.upsert(
          name,
          [{ id: 'same', vector: [0, 1, 0], metadata: { kept: 2 } }],
          workspaceA,
        );
        expect(await provider.count(name, undefined, workspaceA)).toBe(1);
        const [stored] = await provider.get(name, ['same'], workspaceA);
        expect(stored?.metadata).toEqual({ kept: 2 });
      },
    ),
    rule(
      'filter-operators',
      'cada operador declarado selecciona lo mismo que el contrato',
      async (session) => {
        const { provider, workspaceA } = session;
        await prepare(session);
        const name = DEFAULT_COLLECTION_SPEC.name;
        await provider.upsert(name, FILTER_RECORDS, workspaceA);
        const operators =
          provider.vectorStorageLimits?.supportedFilterOperators ?? [];
        const leaves = operators.flatMap((operator) => FILTER_CASES[operator]);
        const filters: readonly VectorFilter[] = [
          ...leaves,
          ...leaves.map((filter) => ({ op: 'not' as const, filter })),
          { op: 'and', filters: leaves.slice(0, 1) },
          { op: 'or', filters: leaves },
          { op: 'not', filter: { op: 'or', filters: leaves.slice(0, 2) } },
          { op: 'and', filters: [] },
          { op: 'or', filters: [] },
        ];
        for (const filter of filters) {
          const expected = FILTER_RECORDS.filter((record) =>
            matchesVectorStorageFilter(filter, record.metadata ?? {}),
          ).map((record) => record.id);
          const label = `filtro ${JSON.stringify(filter)}`;
          const matches = await provider.query(
            name,
            { vector: [1, 1, 1], limit: 10, filter },
            workspaceA,
          );
          expect(matches.map((match) => match.id).sort(), label).toEqual(
            [...expected].sort(),
          );
          expect(
            await provider.count(name, { filter }, workspaceA),
            label,
          ).toBe(expected.length);
        }
      },
    ),
    rule(
      'undeclared-operators',
      'rechaza operadores de filtro no declarados sin ignorarlos',
      async (session) => {
        const { provider, workspaceA } = session;
        await prepare(session);
        if (
          provider.vectorStorageLimits?.supportedFilterOperators.includes('gt')
        ) {
          skip('The provider supports every operator tested.');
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
      },
    ),
    rule(
      'read-your-writes',
      'lee tus propias escrituras inmediatamente',
      async (session) => {
        const { provider, workspaceA } = session;
        await prepare(session);
        requires(provider, 'strong-consistency');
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
      },
    ),
    rule(
      'batch',
      'guarda y recupera un lote grande completo',
      async (session) => {
        const { provider, workspaceA } = session;
        await prepare(session);
        const records = Array.from({ length: 300 }, (_, index) => ({
          id: `batch-${String(index)}`,
          vector: [Math.cos(index), Math.sin(index), 1],
          metadata: { index },
        }));
        await provider.upsert(
          DEFAULT_COLLECTION_SPEC.name,
          records,
          workspaceA,
        );
        expect(
          await provider.count(
            DEFAULT_COLLECTION_SPEC.name,
            undefined,
            workspaceA,
          ),
        ).toBe(300);
        const ids = ['batch-299', 'missing', 'batch-0'];
        const found = await provider.get(
          DEFAULT_COLLECTION_SPEC.name,
          ids,
          workspaceA,
        );
        expect(found.map((record) => record?.id)).toEqual([
          'batch-299',
          undefined,
          'batch-0',
        ]);
      },
    ),
  ],
};
