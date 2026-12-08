import { KnowledgeGraphProviderError } from '@caeher/knowledge-graph-contracts';
import type { GraphSnapshot } from '@caeher/knowledge-graph-graph-model';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GET as getConfig, POST as setConfig } from '@/app/api/config/route';
import { POST as addEdge } from '@/app/api/edges/route';
import { GET as exportGraph } from '@/app/api/export/route';
import { DELETE as clearGraph, GET as getGraph } from '@/app/api/graph/route';
import { POST as importGraph } from '@/app/api/import/route';
import { POST as ingest } from '@/app/api/ingest/route';
import { DELETE as removeNode, POST as saveNode } from '@/app/api/nodes/route';
import type {
  ApiProblem,
  ConfigResponse,
  HealthResponse,
  IngestEvent,
} from '@/lib/api-types';
import { explainError } from '@/server/explain-error';

const url = (path: string): string => `http://localhost${path}`;
const post = (path: string, body: object, headers = {}): Request =>
  new Request(url(path), {
    method: 'POST',
    body: JSON.stringify(body),
    headers,
  });
const snapshot = async (): Promise<GraphSnapshot> =>
  (
    (await (await getGraph(new Request(url('/api/graph')))).json()) as {
      snapshot: GraphSnapshot;
    }
  ).snapshot;
const problemOf = async (response: Response): Promise<ApiProblem> =>
  ((await response.json()) as { problem: ApiProblem }).problem;

const loadSample = async (): Promise<IngestEvent[]> =>
  (await (await ingest(post('/api/ingest', { sample: true }))).text())
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as IngestEvent);

afterEach(async () => {
  vi.unstubAllEnvs();
  await clearGraph(new Request(url('/api/graph'), { method: 'DELETE' }));
});

describe('playground sin claves ni servicios', () => {
  it('procesa el ejemplo, informa por etapas y se puede repetir tras vaciarlo', async () => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const events = await loadSample();
      expect(events.at(-1)).toMatchObject({ type: 'done' });
      expect(events.filter(({ type }) => type === 'warning')).toEqual([]);
      const stages = new Set(
        events.flatMap((event) =>
          event.type === 'progress' ? [event.stage] : [],
        ),
      );
      expect(stages.size).toBeGreaterThanOrEqual(5);
      const graph = await snapshot();
      expect(
        graph.nodes.filter(({ type }) => type === 'document'),
      ).toHaveLength(12);
      expect(graph.edges.some(({ type }) => type === 'REFERENCES')).toBe(true);
      expect(graph.communities.length).toBeGreaterThan(1);
      await clearGraph(new Request(url('/api/graph'), { method: 'DELETE' }));
      expect((await snapshot()).nodes).toEqual([]);
    }
  });

  it('crea, edita, relaciona y elimina nodos', async () => {
    const create = async (label: string): Promise<string> =>
      (
        (await (await saveNode(post('/api/nodes', { label }))).json()) as {
          id: string;
        }
      ).id;
    const a = await create('Uno');
    const b = await create('Dos');
    await saveNode(
      post('/api/nodes', { id: a, label: 'Uno bis', type: 'idea' }),
    );
    const response = await addEdge(
      post('/api/edges', { source: a, target: b, type: 'KNOWS' }),
    );
    expect(response.status).toBe(200);
    const graph = await snapshot();
    expect(graph.nodes.find(({ id }) => id === a)).toMatchObject({
      label: 'Uno bis',
      type: 'idea',
    });
    expect(graph.edges).toMatchObject([
      { source: a, target: b, type: 'KNOWS' },
    ]);
    await removeNode(
      new Request(url(`/api/nodes?id=${b}`), { method: 'DELETE' }),
    );
    expect((await snapshot()).edges).toEqual([]);
  });

  it.each(['json', 'jsonl', 'graphml', 'gexf'])(
    'exporta e importa %s',
    async (format) => {
      await loadSample();
      const before = await snapshot();
      const content = await (
        await exportGraph(new Request(url(`/api/export?format=${format}`)))
      ).text();
      await clearGraph(new Request(url('/api/graph'), { method: 'DELETE' }));
      const response = await importGraph(
        post('/api/import', { format, content, mode: 'replace' }),
      );
      expect(response.status, await response.text()).toBe(204);
      const after = await snapshot();
      expect(after.nodes.map(({ id }) => id).sort()).toEqual(
        before.nodes.map(({ id }) => id).sort(),
      );
      expect(after.edges).toHaveLength(before.edges.length);
    },
  );
});

describe('configuración', () => {
  it('nunca devuelve el valor de una clave', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-super-secret');
    vi.stubEnv('DATABASE_URL', 'postgres://user:hunter2@localhost/db');
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    const body = await (
      await getConfig(new Request(url('/api/config')))
    ).text();
    expect(body).not.toContain('sk-super-secret');
    expect(body).not.toContain('hunter2');
    const { catalog } = JSON.parse(body) as ConfigResponse;
    const missing = (id: string) =>
      catalog.llm.find((option) => option.id === id)?.missing;
    expect(missing('openai')).toEqual([]);
    expect(missing('anthropic')).toEqual(['ANTHROPIC_API_KEY']);
  });

  it('cambia de almacenamiento y conserva el grafo', async () => {
    vi.stubEnv('SQLITE_PATH', ':memory:');
    await saveNode(post('/api/nodes', { label: 'Persiste' }));
    const choose = async (graphStorage: string): Promise<HealthResponse> =>
      (await (
        await setConfig(
          post('/api/config', {
            graphStorage,
            vectorStorage: 'memory',
            llm: 'none',
            embedding: 'local',
            copyData: true,
          }),
        )
      ).json()) as HealthResponse;
    expect((await choose('sqlite')).ok).toBe(true);
    expect((await snapshot()).nodes).toMatchObject([{ label: 'Persiste' }]);
    expect((await choose('memory')).ok).toBe(true);
  });

  it('explica qué variable falta y mantiene la configuración anterior', async () => {
    vi.stubEnv('QDRANT_URL', '');
    const response = await setConfig(
      post('/api/config', {
        graphStorage: 'memory',
        vectorStorage: 'qdrant',
        llm: 'none',
        embedding: 'local',
      }),
    );
    expect(response.status).toBe(400);
    expect((await problemOf(response)).detail).toContain('QDRANT_URL');
    const current = (await (
      await getConfig(new Request(url('/api/config')))
    ).json()) as ConfigResponse;
    expect(current.config.vectorStorage).toBe('memory');
  });

  it('explica que un servicio no responde', async () => {
    // Puerto reservado: nadie escucha en él.
    vi.stubEnv('QDRANT_URL', 'http://127.0.0.1:1');
    const response = await setConfig(
      post('/api/config', {
        graphStorage: 'memory',
        vectorStorage: 'qdrant',
        llm: 'none',
        embedding: 'local',
      }),
    );
    const body = JSON.stringify(await response.json());
    expect(body).toContain('No se pudo conectar con el servicio');
  });
});

describe('errores', () => {
  it('rechaza cambios enviados desde otra página', async () => {
    const response = await saveNode(
      post(
        '/api/nodes',
        { label: 'Intruso' },
        { origin: 'https://example.com', host: 'localhost' },
      ),
    );
    expect(response.status).toBe(403);
    expect((await snapshot()).nodes).toEqual([]);
  });

  it('explica una clave rechazada sin mostrar credenciales', () => {
    const problem = explainError(
      new KnowledgeGraphProviderError(
        'Request to postgres://ana:secreta@db/x failed',
        { context: { status: 401 } },
      ),
    );
    expect(problem.title).toBe('El servicio rechazó la clave');
    expect(problem.detail).not.toContain('secreta');
    expect(problem.hint).toContain('.env.local');
  });
});
