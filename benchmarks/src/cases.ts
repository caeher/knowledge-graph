import type {
  AnalyticsAlgorithm,
  CommunityDetectionAlgorithm,
  GraphStorageProvider,
  LayoutProvider,
  ProcessingContext,
  SourceProvider,
  VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import { createKnowledgeGraph } from '@caeher/knowledge-graph';
import { sha256Hex } from '@caeher/knowledge-graph-graph-model';
import { createBasicLayoutProvider } from '@caeher/knowledge-graph-layout-basic';
import { createD3ForceLayout } from '@caeher/knowledge-graph-layout-d3-force';
import { createForceAtlas2Layout } from '@caeher/knowledge-graph-layout-force-atlas2';
import { createFruchtermanReingoldLayout } from '@caeher/knowledge-graph-layout-fruchterman-reingold';
import { createAnalyticsProvider } from '@caeher/knowledge-graph-provider-analytics';
import { createCommunityProvider } from '@caeher/knowledge-graph-provider-communities';
import { createDictionaryEntityProvider } from '@caeher/knowledge-graph-provider-entities';
import { createChromaStorage } from '@caeher/knowledge-graph-storage-chroma';
import {
  createInMemoryGraphStorage,
  createInMemoryVectorStorage,
} from '@caeher/knowledge-graph-storage-memory';
import { createNeo4jGraphStorage } from '@caeher/knowledge-graph-storage-neo4j';
import { createPgVectorStorage } from '@caeher/knowledge-graph-storage-pgvector';
import { createPostgresGraphStorage } from '@caeher/knowledge-graph-storage-postgres';
import { createQdrantStorage } from '@caeher/knowledge-graph-storage-qdrant';
import { createSqliteGraphStorage } from '@caeher/knowledge-graph-storage-sqlite';

import {
  createDocuments,
  createGraph,
  createRandom,
  createVectors,
  DIMENSIONS,
  exactNeighbors,
  SEED,
} from './dataset.js';
import { summarize, type Measurement } from './results.js';

export interface Servers {
  readonly postgres: string;
  readonly neo4j: {
    readonly uri: string;
    readonly username: string;
    readonly password: string;
  };
  readonly qdrant: string;
  readonly chroma: string;
}

export interface CaseSpec {
  readonly group:
    'graph' | 'vectors' | 'sync' | 'communities' | 'analytics' | 'layout';
  readonly engine: string;
  readonly size: number;
  readonly servers?: Servers | undefined;
  /** Carpeta para las bases de datos en disco. */
  readonly directory: string;
}

/** Mientras se prepara un caso no hay nada que medir; `record` publica lo medido. */
export interface CaseRun {
  readonly spec: CaseSpec;
  readonly ctx: ProcessingContext;
  readonly record: (measurement: Measurement) => void;
}

export const BATCH_SIZE = 500;
export const QUERIES = 200;
export const NEIGHBORS = 10;
const CHANGED_SHARE = 0.01;
const ENTITIES = Array.from(
  { length: 200 },
  (_, index) => `Entidad${String(index)}`,
);

const GRAPH_ENGINES: Readonly<
  Record<string, (spec: CaseSpec) => GraphStorageProvider>
> = {
  memory: () => createInMemoryGraphStorage(),
  sqlite: ({ directory, group, size }) =>
    createSqliteGraphStorage({
      path: `${directory}/${group}-${String(size)}.sqlite`,
    }),
  postgres: (spec) =>
    createPostgresGraphStorage({ connectionString: serversOf(spec).postgres }),
  neo4j: (spec) => createNeo4jGraphStorage(serversOf(spec).neo4j),
};

const VECTOR_ENGINES: Readonly<
  Record<string, (spec: CaseSpec) => VectorStorageProvider>
> = {
  memory: () => createInMemoryVectorStorage(),
  'pgvector-exact': (spec) =>
    createPgVectorStorage({
      connectionString: serversOf(spec).postgres,
      schema: 'bench_exact',
      index: { type: 'none' },
    }),
  'pgvector-hnsw': (spec) =>
    createPgVectorStorage({
      connectionString: serversOf(spec).postgres,
      schema: 'bench_hnsw',
      index: { type: 'hnsw' },
    }),
  qdrant: (spec) => createQdrantStorage({ url: serversOf(spec).qdrant }),
  chroma: (spec) => createChromaStorage({ url: serversOf(spec).chroma }),
};

const LAYOUT_ENGINES: Readonly<
  Record<string, () => readonly [LayoutProvider, object]>
> = {
  hierarchical: () => [
    createBasicLayoutProvider() as LayoutProvider,
    { algorithm: 'hierarchical' },
  ],
  'force-atlas2': () => [
    createForceAtlas2Layout() as LayoutProvider,
    { options: { seed: SEED } },
  ],
  'd3-force': () => [
    createD3ForceLayout() as LayoutProvider,
    { options: { seed: SEED } },
  ],
  'fruchterman-reingold': () => [
    createFruchtermanReingoldLayout() as LayoutProvider,
    { options: { seed: SEED } },
  ],
};

const COMMUNITY_ENGINES: readonly CommunityDetectionAlgorithm[] = [
  'connected-components',
  'label-propagation',
  'louvain',
  'leiden',
];

const ANALYTICS_ENGINES: readonly AnalyticsAlgorithm[] = [
  'degree',
  'pagerank',
  'eigenvector',
  'betweenness-sampling',
  'betweenness',
  'closeness',
];

const LOCAL_ENGINES = new Set(['memory', 'sqlite']);

/** Casos por tamaño; sin servidores, solo los motores que corren en el proceso. */
export function listCases(): readonly {
  readonly group: CaseSpec['group'];
  readonly engine: string;
  readonly local: boolean;
}[] {
  const stored = (group: CaseSpec['group'], engines: object) =>
    Object.keys(engines).map((engine) => ({
      group,
      engine,
      local: LOCAL_ENGINES.has(engine),
    }));
  const computed = (group: CaseSpec['group'], engines: readonly string[]) =>
    engines.map((engine) => ({ group, engine, local: true }));
  return [
    ...stored('graph', GRAPH_ENGINES),
    ...stored('vectors', VECTOR_ENGINES),
    ...stored('sync', GRAPH_ENGINES),
    ...computed('communities', COMMUNITY_ENGINES),
    ...computed('analytics', ANALYTICS_ENGINES),
    ...computed('layout', Object.keys(LAYOUT_ENGINES)),
  ];
}

function serversOf(spec: CaseSpec): Servers {
  if (spec.servers === undefined) {
    throw new Error(`"${spec.engine}" needs a database server.`);
  }
  return spec.servers;
}

function engineFor<T>(engines: Readonly<Record<string, T>>, name: string): T {
  const engine = engines[name];
  if (engine === undefined) {
    throw new Error(`Unknown benchmark engine "${name}".`);
  }
  return engine;
}

function batches<T>(items: readonly T[]): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += BATCH_SIZE) {
    result.push(items.slice(index, index + BATCH_SIZE));
  }
  return result;
}

async function time<T>(
  inputs: readonly T[],
  run: (input: T) => Promise<unknown>,
): Promise<number[]> {
  const durations: number[] = [];
  for (const input of inputs) {
    const start = performance.now();
    await run(input);
    durations.push(performance.now() - start);
  }
  return durations;
}

async function measure<T>(
  { record }: CaseRun,
  name: string,
  inputs: readonly T[],
  run: (input: T) => Promise<unknown>,
  items?: number,
): Promise<void> {
  const durations = await time(inputs, run);
  record({ kind: 'operation', ...summarize(name, durations, items) });
}

async function runGraph(run: CaseRun): Promise<void> {
  const { spec, ctx } = run;
  const { nodes, edges } = createGraph(spec.size);
  const random = createRandom(SEED + 1);
  const ids = Array.from(
    { length: QUERIES },
    () => `n${String(Math.floor(random() * spec.size))}`,
  );
  const storage = engineFor(GRAPH_ENGINES, spec.engine)(spec);
  // El grafo inicializa y cierra el almacenamiento.
  await using graph = createKnowledgeGraph({
    providers: { storage },
    workspace: ctx.workspace,
  });
  await graph.initialize();
  await measure(
    run,
    `escribir nodos (lotes de ${String(BATCH_SIZE)})`,
    batches(nodes),
    (batch) => storage.upsertNodes(batch, ctx),
    nodes.length,
  );
  await measure(
    run,
    `escribir relaciones (lotes de ${String(BATCH_SIZE)})`,
    batches(edges),
    (batch) => storage.upsertEdges(batch, ctx),
    edges.length,
  );
  await measure(run, 'leer un nodo', ids, (id) => storage.getNodes([id], ctx));
  await measure(run, 'vecinos de un nodo', ids, (id) =>
    storage.getNeighbors({ nodeIds: [id], includeNodes: true }, ctx),
  );
  await measure(run, 'filtrar por propiedad (20)', ids.slice(0, 50), (id) =>
    storage.listNodes(
      {
        limit: 20,
        filter: {
          op: 'eq',
          field: { scope: 'properties', path: 'score' },
          value: Number(id.slice(1)) % 1_000,
        },
      },
      ctx,
    ),
  );
  await measure(
    run,
    'recorrido a profundidad 2',
    ids.slice(0, 50),
    async (id) => {
      const steps = storage.traverse(
        { startNodeIds: [id], direction: 'out', maxDepth: 2 },
        ctx,
      );
      const iterator = steps[Symbol.asyncIterator]();
      while ((await iterator.next()).done !== true);
    },
  );
  await measure(run, 'consulta fluida por tipo (20)', ids.slice(0, 10), () =>
    graph.query().nodes({ type: 'person' }).limit(20).execute(),
  );
  await measure(run, 'búsqueda de texto, primera', [0], () =>
    graph.query().search('palabra7').limit(10).execute(),
  );
  await measure(run, 'búsqueda de texto, siguientes', ids.slice(0, 5), () =>
    graph.query().search('palabra9').limit(10).execute(),
  );
}

async function runVectors(run: CaseRun): Promise<void> {
  const { spec, ctx } = run;
  const { vectors, queries } = createVectors(spec.size, QUERIES);
  const storage = engineFor(VECTOR_ENGINES, spec.engine)(spec);
  await using graph = createKnowledgeGraph({
    providers: { vectors: storage },
    workspace: ctx.workspace,
  });
  await graph.initialize();
  const collection = `bench_${String(spec.size)}`;
  await storage.ensureCollection(
    {
      name: collection,
      vectorSpace: {
        model: 'synthetic',
        dimensions: DIMENSIONS,
        metric: 'cosine',
        normalization: 'l2',
      },
    },
    ctx,
  );
  const records = vectors.map((vector, index) => ({ vector, index }));
  await measure(
    run,
    `escribir vectores (lotes de ${String(BATCH_SIZE)})`,
    batches(records),
    (batch) =>
      storage.upsert(
        collection,
        batch.map(({ vector, index }) => ({
          id: `v${String(index)}`,
          vector: Array.from(vector),
          metadata: { tenth: index % 10 },
        })),
        ctx,
      ),
    vectors.length,
  );
  const search = async (name: string, tenth: number | undefined) => {
    const accepts = (index: number): boolean =>
      tenth === undefined || index % 10 === tenth;
    const found: ReadonlySet<string>[] = [];
    const durations = await time(
      queries.map((query) => Array.from(query)),
      async (vector) => {
        const matches = await storage.query(
          collection,
          {
            vector,
            limit: NEIGHBORS,
            ...(tenth === undefined
              ? {}
              : {
                  filter: {
                    op: 'eq',
                    field: { path: 'tenth' },
                    value: tenth,
                  },
                }),
          },
          ctx,
        );
        found.push(new Set(matches.map(({ id }) => id)));
      },
    );
    // Fuera del cronómetro: los vecinos reales, comparando con todos.
    let hits = 0;
    let expected = 0;
    for (const [index, query] of queries.entries()) {
      const exact = exactNeighbors(vectors, query, NEIGHBORS, accepts);
      expected += exact.length;
      hits += exact.filter((id) => found[index]?.has(`v${String(id)}`)).length;
    }
    run.record({
      kind: 'vector-search',
      ...summarize(name, durations),
      recall: hits / expected,
      limit: NEIGHBORS,
    });
  };
  await search('búsqueda', undefined);
  await search('búsqueda con filtro (10 %)', 3);
}

async function createSource(
  contents: Map<string, string>,
): Promise<SourceProvider> {
  return {
    name: 'notes',
    version: '1.0.0',
    kind: 'source',
    capabilities: [],
    execution: 'local',
    async *list() {
      for (const [uri, content] of contents) {
        yield { locator: uri, uri, checksum: await sha256Hex(content) };
      }
    },
    read: async ({ uri }) => {
      const content = contents.get(uri) ?? '';
      return {
        content,
        mimeType: 'text/plain',
        byteLength: Buffer.byteLength(content),
        checksum: await sha256Hex(content),
        origin: { uri },
      };
    },
  };
}

/** Cada documento aporta su nodo y un fragmento: con la mitad se llega al tamaño pedido. */
async function runSync(run: CaseRun): Promise<void> {
  const { spec, ctx } = run;
  const documents = createDocuments(Math.round(spec.size / 2), ENTITIES);
  const contents = new Map(documents.map(({ uri, content }) => [uri, content]));
  await using graph = createKnowledgeGraph({
    workspace: ctx.workspace,
    providers: {
      storage: engineFor(GRAPH_ENGINES, spec.engine)(spec),
      source: [
        {
          kind: 'source',
          name: 'notes',
          provider: await createSource(contents),
        },
      ],
      entity: createDictionaryEntityProvider({
        entries: ENTITIES.map((canonical) => ({
          canonical,
          type: 'concept',
          terms: [canonical],
        })),
      }),
    },
  });
  await graph.initialize();
  const update = async (): Promise<void> => {
    const synced = await graph.sync('notes');
    const built = await graph.buildStream({ batchSize: 100 });
    if (synced.failed > 0 || built.status !== 'completed') {
      throw new Error(
        built.errors[0]?.message ?? 'Some documents could not be synchronized.',
      );
    }
  };
  await measure(run, 'primera construcción', [0], update, documents.length);
  await measure(run, 'sincronizar sin cambios', [0], update, documents.length);
  const changed = Math.max(1, Math.round(documents.length * CHANGED_SHARE));
  for (const { uri, content } of documents.slice(0, changed)) {
    contents.set(
      uri,
      `${content}\n\nTexto añadido sobre ${ENTITIES[0] ?? ''}.`,
    );
  }
  await measure(run, 'sincronizar un 1 % cambiado', [0], update, changed);
}

const REPETITIONS = 3;
const rounds = Array.from({ length: REPETITIONS }, (_, index) => index);

async function runCommunities(run: CaseRun): Promise<void> {
  const graph = createGraph(run.spec.size);
  const provider = createCommunityProvider();
  await measure(run, 'detectar', rounds, () =>
    provider.detect(
      {
        ...graph,
        options: {
          algorithm: run.spec.engine as CommunityDetectionAlgorithm,
          seed: SEED,
        },
      },
      run.ctx,
    ),
  );
}

async function runAnalytics(run: CaseRun): Promise<void> {
  const graph = createGraph(run.spec.size);
  const provider = createAnalyticsProvider();
  const algorithm = run.spec.engine as AnalyticsAlgorithm;
  await measure(run, 'calcular', rounds, () =>
    provider.run(
      {
        ...graph,
        metrics: [{ algorithm, options: { seed: SEED, sampleSize: 100 } }],
      },
      run.ctx,
    ),
  );
}

async function runLayout(run: CaseRun): Promise<void> {
  const { nodes, edges } = createGraph(run.spec.size);
  const [provider, extra] = engineFor(LAYOUT_ENGINES, run.spec.engine)();
  await measure(run, 'colocar', rounds, () =>
    provider.compute({ nodes, edges, ...extra }, run.ctx),
  );
}

export async function runCase(run: CaseRun): Promise<void> {
  const { group } = run.spec;
  switch (group) {
    case 'graph':
      return runGraph(run);
    case 'vectors':
      return runVectors(run);
    case 'sync':
      return runSync(run);
    case 'communities':
      return runCommunities(run);
    case 'analytics':
      return runAnalytics(run);
    case 'layout':
      return runLayout(run);
    default: {
      const _exhaustive: never = group;
      throw new Error(`Unknown benchmark group "${String(_exhaustive)}".`);
    }
  }
}
