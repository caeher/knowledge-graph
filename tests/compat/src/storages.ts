import type {
  CacheProvider,
  GraphStorageProvider,
  VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import { createChromaStorage } from '@caeher/knowledge-graph-storage-chroma';
import {
  createInMemoryCache,
  createInMemoryGraphStorage,
  createInMemoryVectorStorage,
} from '@caeher/knowledge-graph-storage-memory';
import { createNeo4jGraphStorage } from '@caeher/knowledge-graph-storage-neo4j';
import { createPgVectorStorage } from '@caeher/knowledge-graph-storage-pgvector';
import { createPostgresGraphStorage } from '@caeher/knowledge-graph-storage-postgres';
import { createQdrantStorage } from '@caeher/knowledge-graph-storage-qdrant';
import { createRedisCache } from '@caeher/knowledge-graph-storage-redis';
import { createSqliteGraphStorage } from '@caeher/knowledge-graph-storage-sqlite';

export interface Servers {
  readonly postgres: string;
  readonly neo4j: {
    readonly uri: string;
    readonly username: string;
    readonly password: string;
  };
  readonly qdrant: string;
  readonly chroma: string;
  readonly redis: string;
}

/** Direcciones que nadie atiende: crear un provider no abre conexiones. */
export const OFFLINE_SERVERS: Servers = {
  postgres: 'postgres://localhost:1/kg',
  neo4j: { uri: 'bolt://localhost:1', username: 'neo4j', password: 'offline' },
  qdrant: 'http://localhost:1',
  chroma: 'http://localhost:1',
  redis: 'redis://localhost:1',
};

export const GRAPH_STORAGES = {
  memory: () => createInMemoryGraphStorage(),
  sqlite: () => createSqliteGraphStorage({ path: ':memory:' }),
  postgres: (servers) =>
    createPostgresGraphStorage({ connectionString: servers.postgres }),
  neo4j: (servers) => createNeo4jGraphStorage(servers.neo4j),
} satisfies Record<string, (servers: Servers) => GraphStorageProvider>;

export const VECTOR_STORAGES = {
  memory: () => createInMemoryVectorStorage(),
  pgvector: (servers) =>
    createPgVectorStorage({ connectionString: servers.postgres }),
  qdrant: (servers) => createQdrantStorage({ url: servers.qdrant }),
  chroma: (servers) => createChromaStorage({ url: servers.chroma }),
} satisfies Record<string, (servers: Servers) => VectorStorageProvider>;

export const CACHES = {
  memory: () => createInMemoryCache(),
  redis: (servers) => createRedisCache({ url: servers.redis }),
} satisfies Record<string, (servers: Servers) => CacheProvider>;

export interface Combination {
  readonly graph: keyof typeof GRAPH_STORAGES;
  readonly vectors: keyof typeof VECTOR_STORAGES;
  readonly cache: keyof typeof CACHES;
}

/** Cada motor aparece al menos una vez y cada base de datos, con dos compañeros. */
export const COMBINATIONS: readonly Combination[] = [
  { graph: 'sqlite', vectors: 'memory', cache: 'memory' },
  { graph: 'sqlite', vectors: 'chroma', cache: 'memory' },
  { graph: 'postgres', vectors: 'pgvector', cache: 'redis' },
  { graph: 'postgres', vectors: 'qdrant', cache: 'redis' },
  { graph: 'neo4j', vectors: 'pgvector', cache: 'redis' },
  { graph: 'neo4j', vectors: 'chroma', cache: 'redis' },
  { graph: 'memory', vectors: 'qdrant', cache: 'memory' },
];

export const isLocal = ({ graph, vectors, cache }: Combination): boolean =>
  (graph === 'memory' || graph === 'sqlite') &&
  vectors === 'memory' &&
  cache === 'memory';

export const nameOf = ({ graph, vectors, cache }: Combination): string =>
  `${graph} + ${vectors} + ${cache}`;
