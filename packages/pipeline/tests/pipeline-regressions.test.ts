import { KnowledgeGraphValidationError } from '@caeher/knowledge-graph-contracts';
import type { CacheProvider } from '@caeher/knowledge-graph-contracts';
import { createEventBus } from '@caeher/knowledge-graph-event-system';
import { createInMemoryCache } from '@caeher/knowledge-graph-storage-memory';
import { describe, expect, it, vi } from 'vitest';

import {
  asAnyStageDefinition,
  defineStage,
  runPipeline,
  type RunPipelineOptions,
  type StageDefinition,
} from '../src/index.js';

type Run = StageDefinition['run'];

function stage(
  id: string,
  scope: StageDefinition['scope'],
  run: Run,
  extra: Partial<StageDefinition> = {},
) {
  return asAnyStageDefinition(
    defineStage({ id, version: '1', scope, run, ...extra }),
  );
}

function run(
  options: Pick<RunPipelineOptions, 'stages' | 'documents'> &
    Partial<RunPipelineOptions>,
) {
  return runPipeline({
    pipelineId: 'p',
    providers: {
      resolve() {
        throw new Error('sin providers');
      },
    },
    events: createEventBus(),
    workspace: { root: 'ws' },
    ...options,
  });
}

describe('caché de etapas', () => {
  it('devuelve el texto original y no su versión redactada', async () => {
    const cache = createInMemoryCache();
    const seen: unknown[] = [];
    const options = {
      cache,
      documents: [{ id: 'd' }],
      stages: [
        stage('parse', 'document', async () => ({ text: 'hola', token: 't' })),
        stage(
          'use',
          'document',
          async (_ctx, input) => {
            seen.push(input['parse']);
          },
          { dependsOn: ['parse'], storable: false },
        ),
      ],
    };
    await run(options);
    const second = await run(options);
    expect(second.stages[0]?.reused).toBe(1);
    expect(seen[1]).toEqual({ text: 'hola', token: 't' });
  });

  it('recalcula cuando solo cambia el texto del documento', async () => {
    const cache = createInMemoryCache();
    const parse = vi.fn<Run>(async (_ctx, input) => ({
      text: input['content'],
    }));
    const upper = vi.fn<Run>(async (_ctx, input) => input['parse']);
    const stages = [
      stage('parse', 'document', parse),
      stage('upper', 'document', upper, { dependsOn: ['parse'] }),
    ];
    for (const content of ['uno', 'dos', 'dos']) {
      await run({ cache, stages, documents: [{ id: 'd', data: { content } }] });
    }
    expect(parse).toHaveBeenCalledTimes(2);
    expect(upper).toHaveBeenCalledTimes(2);
  });

  it('reutiliza undefined e ignora valores que JSON alteraría', async () => {
    const cache = createInMemoryCache();
    const nothing = vi.fn<Run>(async () => undefined);
    const map = vi.fn<Run>(async () => new Map([['a', 1]]));
    const outputs: unknown[] = [];
    const options = {
      cache,
      documents: [{ id: 'd' }],
      stages: [
        stage('nothing', 'document', nothing),
        stage('map', 'document', map),
        stage(
          'use',
          'document',
          async (_ctx, input) => {
            outputs.push(input);
          },
          { dependsOn: ['nothing', 'map'], storable: false },
        ),
      ],
    };
    await run(options);
    await run(options);
    expect(nothing).toHaveBeenCalledTimes(1);
    expect(map).toHaveBeenCalledTimes(2);
    expect(outputs[1]).toEqual({
      nothing: undefined,
      map: new Map([['a', 1]]),
    });
  });

  it('un fallo de la caché no hace fallar la etapa', async () => {
    const cache: CacheProvider = {
      ...createInMemoryCache(),
      get: () => Promise.reject(new Error('get')),
      set: () => Promise.reject(new Error('set')),
    };
    const report = await run({
      cache,
      documents: [{ id: 'd' }],
      stages: [stage('a', 'document', async () => 1)],
    });
    expect(report.status).toBe('completed');
  });

  it('un cambio de configuración invalida también a las dependientes indirectas', async () => {
    const cache = createInMemoryCache();
    const last = vi.fn<Run>(async () => 'c');
    for (const version of [1, 2]) {
      await run({
        cache,
        documents: [{ id: 'd' }],
        stages: [
          stage('a', 'document', async () => 'igual', {
            cacheConfig: { prompt: `v${String(version)}` },
          }),
          stage('b', 'document', async () => 'igual', { dependsOn: ['a'] }),
          stage('c', 'document', last, { dependsOn: ['b'] }),
        ],
      });
    }
    expect(last).toHaveBeenCalledTimes(2);
  });

  it('rechaza forzar desde una etapa desconocida', async () => {
    await expect(
      run({
        documents: [],
        stages: [stage('a', 'document', async () => 1)],
        forceExecution: { fromStageId: 'x' },
      }),
    ).rejects.toThrow(KnowledgeGraphValidationError);
  });
});

describe('ejecución', () => {
  it('agrega las salidas de ámbitos más finos en el orden de entrada', async () => {
    let total: unknown;
    let perDocument: unknown;
    await run({
      documents: [
        { id: 'z', chunks: [{ id: '2x' }, { id: '1x' }] },
        { id: 'a', chunks: [{ id: 'c' }] },
        { id: 'bad' },
      ],
      stages: [
        stage(
          'doc',
          'document',
          async (_ctx, _input, item) => {
            if (item?.documentId === 'bad') throw new Error('roto');
            if (item?.documentId === 'z') {
              await new Promise((resolve) => setTimeout(resolve, 10));
            }
            return item?.documentId;
          },
          { onError: 'skip-document' },
        ),
        stage('chunk', 'chunk', async (_ctx, _input, item) =>
          item?.kind === 'chunk' ? item.chunkId : undefined,
        ),
        stage(
          'join',
          'document',
          async (_ctx, input, item) => {
            if (item?.documentId === 'z') perDocument = input['chunk'];
          },
          { dependsOn: ['chunk'] },
        ),
        stage(
          'all',
          'global',
          async (_ctx, input) => {
            total = input;
          },
          { dependsOn: ['doc', 'chunk', 'join'] },
        ),
      ],
    });
    expect(Object.entries(perDocument as object)).toEqual([
      ['2x', '2x'],
      ['1x', '1x'],
    ]);
    expect(Object.entries((total as { doc: object }).doc)).toEqual([
      ['z', 'z'],
      ['a', 'a'],
    ]);
    expect(total).toMatchObject({ chunk: { a: { c: 'c' } } });
  });

  it('con política stop no inicia más elementos e interrumpe los que siguen', async () => {
    const started: string[] = [];
    const failed = vi.fn();
    const events = createEventBus();
    events.on('pipeline:failed', failed);
    const report = await run({
      events,
      concurrency: 2,
      documents: ['ok', 'bad', 'c', 'd'].map((id) => ({ id })),
      stages: [
        stage('work', 'document', async (ctx, _input, item) => {
          started.push(item?.documentId ?? '');
          if (item?.documentId === 'bad') throw new Error('roto');
          await new Promise((_resolve, reject) => {
            ctx.signal.addEventListener('abort', () => {
              reject(new Error('interrumpido'));
            });
          });
        }),
      ],
    });
    expect(started).toEqual(['ok', 'bad']);
    expect(report).toMatchObject({
      status: 'failed',
      documents: { total: 4, processed: 0, failed: 1 },
      stages: [{ stageId: 'work', failed: 1 }],
      errors: [{ stageId: 'work', documentId: 'bad', message: 'roto' }],
    });
    expect(failed.mock.calls[0]?.[0]).toMatchObject({ stageId: 'work' });
  });

  it('el límite de concurrencia es común a todas las etapas', async () => {
    let active = 0;
    let peak = 0;
    const work: Run = async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      active -= 1;
    };
    await run({
      concurrency: 2,
      documents: ['a', 'b', 'c'].map((id) => ({ id })),
      stages: [stage('x', 'document', work), stage('y', 'document', work)],
    });
    expect(peak).toBe(2);
  });

  it('añade los identificadores de ejecución a los registros', async () => {
    const info = vi.fn();
    const noop = () => undefined;
    await run({
      executionId: 'exec',
      logger: { debug: noop, info, warn: noop, error: noop },
      documents: [],
      stages: [
        stage('g', 'global', async (ctx) => {
          ctx.logger.info('hola');
        }),
      ],
    });
    expect(info).toHaveBeenCalledWith('hola', {
      executionId: 'exec',
      pipelineId: 'p',
      stageId: 'g',
    });
  });
});
