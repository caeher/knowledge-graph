import { Neo4jContainer } from '@testcontainers/neo4j';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { GenericContainer, Wait } from 'testcontainers';

import type { Servers } from './cases.js';

export const IMAGES = {
  postgres: 'pgvector/pgvector:pg16',
  neo4j: 'neo4j:5.26-community',
  qdrant: 'qdrant/qdrant:v1.15.4',
  chroma: 'chromadb/chroma:1.0.20',
} as const;

export interface RunningServers {
  readonly servers: Servers;
  readonly stop: () => Promise<void>;
}

export async function startServers(): Promise<RunningServers> {
  const starting = [
    new PostgreSqlContainer(IMAGES.postgres)
      // El índice HNSW se construye en memoria compartida.
      .withSharedMemorySize(1024 ** 3)
      .start(),
    new Neo4jContainer(IMAGES.neo4j).start(),
    new GenericContainer(IMAGES.qdrant)
      .withExposedPorts(6333)
      .withWaitStrategy(Wait.forHttp('/readyz', 6333))
      .start(),
    new GenericContainer(IMAGES.chroma)
      .withExposedPorts(8000)
      .withWaitStrategy(Wait.forHttp('/api/v2/heartbeat', 8000))
      .start(),
  ] as const;
  const stop = async (): Promise<void> => {
    const settled = await Promise.allSettled(starting);
    await Promise.all(
      settled.map((item) =>
        item.status === 'fulfilled' ? item.value.stop() : undefined,
      ),
    );
  };
  try {
    const [postgres, neo4j, qdrant, chroma] = await Promise.all(starting);
    const url = (container: typeof qdrant, port: number): string =>
      `http://${container.getHost()}:${String(container.getMappedPort(port))}`;
    return {
      stop,
      servers: {
        postgres: postgres.getConnectionUri(),
        neo4j: {
          uri: neo4j.getBoltUri(),
          username: neo4j.getUsername(),
          password: neo4j.getPassword(),
        },
        qdrant: url(qdrant, 6333),
        chroma: url(chroma, 8000),
      },
    };
  } catch (error) {
    await stop();
    throw error;
  }
}
