import { Neo4jContainer } from '@testcontainers/neo4j';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { GenericContainer, Wait } from 'testcontainers';
import type { TestProject } from 'vitest/node';

import type { Servers } from '../src/storages.js';

declare module 'vitest' {
  export interface ProvidedContext {
    /** `null` si no hay Docker: solo se ejecutan las combinaciones locales. */
    readonly servers: Servers | null;
  }
}

interface Stoppable {
  stop(): Promise<unknown>;
}

export default async function setup(
  project: TestProject,
): Promise<() => Promise<void>> {
  const started: Stoppable[] = [];
  const track = async <T extends Stoppable>(start: Promise<T>): Promise<T> => {
    const container = await start;
    started.push(container);
    return container;
  };
  const stop = async (): Promise<void> => {
    await Promise.all(started.map((container) => container.stop()));
  };
  const starting = [
    track(new PostgreSqlContainer('pgvector/pgvector:pg16').start()),
    track(new Neo4jContainer('neo4j:5.26-community').start()),
    track(
      new GenericContainer('qdrant/qdrant:v1.15.4')
        .withExposedPorts(6333)
        .withWaitStrategy(Wait.forHttp('/readyz', 6333))
        .start(),
    ),
    track(
      new GenericContainer('chromadb/chroma:1.0.20')
        .withExposedPorts(8000)
        .withWaitStrategy(Wait.forHttp('/api/v2/heartbeat', 8000))
        .start(),
    ),
    track(
      new GenericContainer('redis:7.2-alpine')
        .withExposedPorts(6379)
        .withWaitStrategy(Wait.forLogMessage('Ready to accept connections'))
        .start(),
    ),
  ] as const;
  try {
    const [postgres, neo4j, qdrant, chroma, redis] =
      await Promise.all(starting);
    project.provide('servers', {
      postgres: postgres.getConnectionUri(),
      neo4j: {
        uri: neo4j.getBoltUri(),
        username: neo4j.getUsername(),
        password: neo4j.getPassword(),
      },
      qdrant: `http://${qdrant.getHost()}:${String(qdrant.getMappedPort(6333))}`,
      chroma: `http://${chroma.getHost()}:${String(chroma.getMappedPort(8000))}`,
      redis: `redis://${redis.getHost()}:${String(redis.getMappedPort(6379))}`,
    });
  } catch (error) {
    await Promise.allSettled(starting);
    await stop();
    // En CI, omitir las pruebas en silencio ocultaría un fallo del entorno.
    if (process.env['KG_REQUIRE_CONTAINERS'] === '1') {
      throw error;
    }
    console.warn(
      'Docker no está disponible; solo se prueban los almacenamientos locales.',
      error,
    );
    project.provide('servers', null);
  }
  return stop;
}
