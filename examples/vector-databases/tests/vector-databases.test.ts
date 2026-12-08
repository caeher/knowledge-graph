import { randomUUID } from 'node:crypto';

import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { GenericContainer, Wait } from 'testcontainers';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { DATABASES, type DatabaseName } from '../src/databases.js';
import { buildAndSearch } from '../src/search.js';

const urls: Partial<Record<DatabaseName, string>> = { memory: '' };
const stops: (() => Promise<unknown>)[] = [];

async function startHttp(image: string, port: number, ready: string) {
  const container = await new GenericContainer(image)
    .withExposedPorts(port)
    .withWaitStrategy(Wait.forHttp(ready, port))
    .start();
  stops.push(() => container.stop());
  return `http://${container.getHost()}:${String(container.getMappedPort(port))}`;
}

beforeAll(async () => {
  const started = await Promise.allSettled([
    new PostgreSqlContainer('pgvector/pgvector:pg16')
      .start()
      .then((container) => {
        stops.push(() => container.stop());
        urls.pgvector = container.getConnectionUri();
      }),
    startHttp('qdrant/qdrant:v1.15.4', 6333, '/readyz').then((url) => {
      urls.qdrant = url;
    }),
    startHttp('chromadb/chroma:1.0.20', 8000, '/api/v2/heartbeat').then(
      (url) => {
        urls.chroma = url;
      },
    ),
  ]);
  const failure = started.find((item) => item.status === 'rejected');
  if (failure !== undefined && process.env['KG_REQUIRE_CONTAINERS'] === '1') {
    throw failure.reason;
  }
});

afterAll(() => Promise.all(stops.map((stop) => stop())));

it.each(Object.keys(DATABASES) as DatabaseName[])(
  'el mismo programa encuentra lo mismo con %s',
  async (name) => {
    const url = urls[name];
    if (url === undefined) {
      console.warn(`Docker no está disponible; se omite ${name}.`);
      return;
    }
    const text = 'Los perros necesitan pasear.';
    const workspace = randomUUID();
    const expected = await buildAndSearch(DATABASES.memory(), text, workspace);
    expect(expected[0]).toBe(text);
    expect(await buildAndSearch(DATABASES[name](url), text, workspace)).toEqual(
      expected,
    );
  },
);
