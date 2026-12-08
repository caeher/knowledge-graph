import { readFileSync } from 'node:fs';

import type { EmbeddingProvider } from '@caeher/knowledge-graph-contracts';
import {
  createKnowledgeGraph,
  KNOWLEDGE_GRAPH_VERSION,
} from '@caeher/knowledge-graph';
import type { GraphSnapshot } from '@caeher/knowledge-graph-graph-model';
import {
  asAnyStageDefinition,
  defineStage,
} from '@caeher/knowledge-graph-pipeline';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';

import {
  createPluginHost,
  definePlugin,
  loadPlugins,
  type PluginDefinition,
} from '../src/index.js';

const plugin = (
  name: string,
  extra: Partial<PluginDefinition> = {},
): PluginDefinition =>
  definePlugin({
    name,
    version: '1.0.0',
    core: KNOWLEDGE_GRAPH_VERSION,
    ...extra,
  });

const embedding = (
  name: string,
  hooks: Pick<EmbeddingProvider, 'initialize' | 'dispose'> = {},
) => ({
  kind: 'embedding' as const,
  name,
  provider: {
    name,
    version: '1.0.0',
    kind: 'embedding',
    capabilities: [],
    execution: 'local',
    ...hooks,
  } as unknown as EmbeddingProvider,
});

describe('versiones y dependencias', () => {
  it('la versión pública coincide con la del paquete', () => {
    const manifest = JSON.parse(
      readFileSync(new URL('../../core/package.json', import.meta.url), 'utf8'),
    ) as { version: string };
    expect(KNOWLEDGE_GRAPH_VERSION).toBe(manifest.version);
  });

  it('rechaza definiciones mal formadas', () => {
    expect(() => plugin('', { version: 'uno', core: 'algo' })).toThrow(
      expect.objectContaining({
        issues: [
          expect.objectContaining({ path: 'name' }),
          expect.objectContaining({ path: 'version' }),
          expect.objectContaining({ path: 'core' }),
        ],
      }),
    );
  });

  it('rechaza un core incompatible con el motivo', async () => {
    await using graph = createKnowledgeGraph();
    const setup = vi.fn();
    await expect(
      loadPlugins(graph, [plugin('a', { core: '^99.0.0', setup })]),
    ).rejects.toThrow(
      `Plugin "a" 1.0.0 requires @caeher/knowledge-graph ^99.0.0, but the installed version is ${KNOWLEDGE_GRAPH_VERSION}.`,
    );
    expect(setup).not.toHaveBeenCalled();
  });

  it('carga cada plugin detrás de sus dependencias', async () => {
    await using graph = createKnowledgeGraph();
    const order: string[] = [];
    const track = (name: string, dependencies: Record<string, string> = {}) =>
      plugin(name, {
        dependencies,
        setup: () => {
          order.push(name);
        },
      });
    const host = await loadPlugins(graph, [
      track('c', { a: '^1.0.0', b: '1.x' }),
      track('b', { a: '>=1' }),
      track('a'),
    ]);
    expect(order).toEqual(['a', 'b', 'c']);
    expect(host.plugins.map(({ name }) => name)).toEqual(order);
    await host.load([track('d', { c: '*' })]);
    expect(order.at(-1)).toBe('d');
  });

  it.each([
    [[plugin('a', { dependencies: { b: '^1.0.0' } })], /"b".*not loaded/],
    [
      [plugin('a', { dependencies: { b: '^2.0.0' } }), plugin('b')],
      /"b" \^2\.0\.0, but the version is 1\.0\.0/,
    ],
    [
      [
        plugin('a', { dependencies: { b: '*' } }),
        plugin('b', { dependencies: { c: '*' } }),
        plugin('c', { dependencies: { a: '*' } }),
      ],
      /a → b → c → a/,
    ],
    [[plugin('a'), plugin('a')], /already loaded/],
  ])('detecta dependencias imposibles (%#)', async (plugins, message) => {
    await using graph = createKnowledgeGraph();
    await expect(loadPlugins(graph, plugins)).rejects.toThrow(message);
  });
});

describe('carga y retirada', () => {
  const full = (dispose = vi.fn()) =>
    plugin('full', {
      nodeTypes: [{ type: 'ship' }],
      edgeTypes: [{ type: 'SAILS_TO' }],
      validators: [
        {
          name: 'labels',
          validateNode: () => {
            throw new Error('rejected');
          },
        },
      ],
      stages: [
        asAnyStageDefinition(
          defineStage({
            id: 'ships',
            version: '1',
            scope: 'global',
            run: async () => ({}),
          }),
        ),
      ],
      listeners: { 'node:created': dispose },
      algorithms: { size: ({ nodes }: GraphSnapshot) => nodes.length },
      query: { ships: (query) => query.nodes({ type: 'ship' }) },
      serializers: { ids: { mediaType: 'text/plain', export: () => '' } },
      providers: [embedding('vectors', { dispose: () => void dispose() })],
    });

  it('si falla uno no queda nada de ninguno', async () => {
    await using graph = createKnowledgeGraph({ types: { strict: true } });
    const host = createPluginHost(graph);
    const dispose = vi.fn();
    const broken = plugin('broken', {
      dependencies: { full: '*' },
      setup: () => {
        throw new Error('boom');
      },
    });
    await expect(host.load([broken, full(dispose)])).rejects.toThrow('boom');

    expect(host.plugins).toEqual([]);
    expect(host.formats).toEqual([]);
    expect(graph.providers.list('embedding')).toEqual([]);
    expect(dispose).toHaveBeenCalledOnce();
    expect('ships' in host.query()).toBe(false);
    await expect(
      graph.nodes.add({ id: 'a', type: 'ship', label: 'A' }),
    ).rejects.toThrow(/not registered/);
    await graph.nodes.add({ id: 'b', type: 'concept', label: 'B' });
    expect(dispose).toHaveBeenCalledOnce();
    // Todo quedó libre para volver a intentarlo.
    await host.load([full()]);
  });

  it('deshace un provider que no se inicializa', async () => {
    await using graph = createKnowledgeGraph();
    const host = createPluginHost(graph);
    const failing = plugin('failing', {
      nodeTypes: [{ type: 'ship' }],
      providers: [
        embedding('vectors', {
          initialize: () => Promise.reject(new Error('offline')),
        }),
      ],
    });
    await expect(host.load([failing])).rejects.toThrow('offline');
    expect(graph.providers.list('embedding')).toEqual([]);
    await host.load([plugin('other', { nodeTypes: [{ type: 'ship' }] })]);
  });

  it('retira todo, pero no si otro lo necesita', async () => {
    await using graph = createKnowledgeGraph();
    const dispose = vi.fn();
    const cleanup = vi.fn();
    const host = await loadPlugins(graph, [
      full(dispose),
      plugin('child', { dependencies: { full: '*' }, setup: () => cleanup }),
    ]);
    await expect(host.unload('full')).rejects.toThrow(/"child" depends on it/);
    await host.unload('child');
    expect(cleanup).toHaveBeenCalledOnce();
    await host.unload('full');
    expect(dispose).toHaveBeenCalledOnce();
    await graph.nodes.add({ id: 'a', type: 'ship', label: 'A' });
    expect(dispose).toHaveBeenCalledOnce();
    await expect(host.unload('full')).rejects.toThrow(/not loaded/);
    await expect(host.export('ids')).rejects.toThrow(/Available: none/);
    expect((await graph.build()).pipeline.stages).not.toContainEqual(
      expect.objectContaining({ stageId: 'ships' }),
    );
  });

  it.each<[string, Partial<PluginDefinition>]>([
    ['node type "ship"', { nodeTypes: [{ type: 'ship' }] }],
    ['edge type "SAILS_TO"', { edgeTypes: [{ type: 'SAILS_TO' }] }],
    ['validator "labels"', { validators: [{ name: 'labels' }] }],
    ['algorithm "size"', { algorithms: { size: () => 0 } }],
    ['query extension "ships"', { query: { ships: () => 0 } }],
    [
      'serializer "ids"',
      { serializers: { ids: { mediaType: 'text/plain', export: () => '' } } },
    ],
    ['embedding provider "vectors"', { providers: [embedding('vectors')] }],
  ])('explica el conflicto: %s', async (what, extra) => {
    await using graph = createKnowledgeGraph();
    const host = await loadPlugins(graph, [full()]);
    await expect(host.load([plugin('second', extra)])).rejects.toThrow(
      `Plugin "second" cannot register the ${what}: plugin "full" already registered it.`,
    );
    expect(host.plugins.map(({ name }) => name)).toEqual(['full']);
  });

  it('no permite ocultar lo que ya trae el grafo', async () => {
    await using graph = createKnowledgeGraph();
    const host = createPluginHost(graph);
    await expect(
      host.load([plugin('a', { query: { limit: () => 0 } })]),
    ).rejects.toThrow(/the graph already has one/);
    await expect(
      host.load([plugin('a', { nodeTypes: [{ type: 'concept' }] })]),
    ).rejects.toThrow(/already registered/);
  });
});

it('los validadores también revisan lo importado', async () => {
  await using source = createKnowledgeGraph();
  await source.nodes.add({ id: 'a', type: 'concept', label: 'prohibido' });
  const { body } = await source.export();
  await using graph = createKnowledgeGraph();
  await loadPlugins(graph, [
    plugin('rules', {
      validators: [
        {
          name: 'words',
          validateNode: ({ label }) => {
            if (label === 'prohibido') {
              throw new Error('forbidden label');
            }
          },
        },
      ],
    }),
  ]);
  await expect(graph.import(body)).rejects.toThrow('forbidden label');
  expect((await graph.snapshot()).nodes).toEqual([]);
});

it('las extensiones conservan sus tipos en toda la cadena', async () => {
  await using graph = createKnowledgeGraph();
  const concepts = definePlugin({
    name: 'concepts',
    version: '1.0.0',
    core: '*',
    query: {
      concepts: (query) => query.nodes({ type: 'concept' }),
      labels: async (query, prefix: string) =>
        (await query.execute()).nodes.map(({ label }) => `${prefix}${label}`),
    },
  });
  const maths = definePlugin({
    name: 'maths',
    version: '1.0.0',
    core: '*',
    algorithms: {
      scaled: ({ nodes }: GraphSnapshot, { by }: { by: number }) =>
        nodes.length * by,
    },
  });
  const host = await loadPlugins(graph, [concepts, maths]);
  await graph.nodes.addMany([
    { id: 'a', type: 'concept', label: 'A' },
    { id: 'b', type: 'document', label: 'B' },
  ]);
  const labels = await host.query().limit(5).concepts().limit(1).labels('#');
  expectTypeOf(labels).toEqualTypeOf<string[]>();
  expect(labels).toEqual(['#A']);
  const scaled = await host.run('scaled', { by: 3 });
  expectTypeOf(scaled).toEqualTypeOf<number>();
  expect(scaled).toBe(6);
  // @ts-expect-error el algoritmo exige sus opciones
  await expect(host.run('scaled')).rejects.toThrow();
  // @ts-expect-error ningún plugin aporta este método
  expect(host.query().missing).toBeUndefined();
  // Otro espacio de trabajo usa los mismos plugins con sus propios datos.
  expect(
    await host.query(graph.workspace('child')).concepts().count(),
  ).toBeTypeOf('number');
});
