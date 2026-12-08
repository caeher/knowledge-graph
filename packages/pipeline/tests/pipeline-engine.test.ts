import {
  KnowledgeGraphCancelledError,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphValidationError,
} from '@caeher/knowledge-graph-contracts';
import type {
  Provider,
  ProviderKind,
  ProviderResolver,
} from '@caeher/knowledge-graph-contracts';
import { createEventBus } from '@caeher/knowledge-graph-event-system';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  activeStages,
  asAnyStageDefinition,
  createPipelineDefinition,
  defineStage,
  insertStage,
  omitStage,
  reorderStages,
  replaceStage,
  runPipeline,
  validatePipelineDefinition,
} from '../src/index.js';

const workspace = { root: '/tmp/kg-test' };

function createTestResolver(providers: Provider[] = []): ProviderResolver {
  const byKind = new Map<string, Provider>();
  for (const provider of providers) {
    byKind.set(provider.kind, provider);
  }
  return {
    resolve<K extends ProviderKind>(kind: K): Provider<K> {
      const provider = byKind.get(kind);
      if (!provider) {
        throw new KnowledgeGraphConfigurationError(
          `Provider kind "${kind}" is not registered.`,
        );
      }
      return provider as Provider<K>;
    },
  };
}

describe('pipeline validation', () => {
  it('rejects missing dependencies before execution', () => {
    const stage = defineStage({
      id: 'orphan',
      version: '1',
      scope: 'global',
      dependsOn: ['missing'],
      run: async () => undefined,
    });

    expect(() =>
      createPipelineDefinition({
        id: 'p',
        stages: [asAnyStageDefinition(stage)],
      }),
    ).toThrow(KnowledgeGraphValidationError);
  });

  it('rejects cyclic dependencies before execution', () => {
    const a = defineStage({
      id: 'a',
      version: '1',
      scope: 'global',
      dependsOn: ['b'],
      run: async () => undefined,
    });
    const b = defineStage({
      id: 'b',
      version: '1',
      scope: 'global',
      dependsOn: ['a'],
      run: async () => undefined,
    });

    expect(() =>
      createPipelineDefinition({
        id: 'p',
        stages: [asAnyStageDefinition(a), asAnyStageDefinition(b)],
      }),
    ).toThrow(/cycle/i);
  });

  it('rejects missing required providers during validation', () => {
    const stage = defineStage({
      id: 'embed',
      version: '1',
      scope: 'document',
      requiresProviders: [{ kind: 'embedding' }],
      run: async () => undefined,
    });
    const pipeline = createPipelineDefinition({
      id: 'p',
      stages: [asAnyStageDefinition(stage)],
    });

    expect(() =>
      validatePipelineDefinition(pipeline, {
        providers: createTestResolver(),
      }),
    ).toThrow(KnowledgeGraphConfigurationError);
  });
});

describe('pipeline mutations', () => {
  const base = defineStage({
    id: 'parse',
    version: '1',
    scope: 'document',
    run: async () => ({ ok: true }),
  });

  it('inserts, replaces, omits and reorders stages', () => {
    let pipeline = createPipelineDefinition({
      id: 'p',
      stages: [asAnyStageDefinition(base)],
    });

    const chunk = defineStage({
      id: 'chunk',
      version: '1',
      scope: 'document',
      dependsOn: ['parse'],
      run: async () => ({ chunks: 1 }),
    });
    pipeline = insertStage(pipeline, asAnyStageDefinition(chunk));

    const upgraded = defineStage({
      id: 'parse',
      version: '2',
      scope: 'document',
      run: async () => ({ ok: true, v: 2 }),
    });
    pipeline = replaceStage(pipeline, 'parse', asAnyStageDefinition(upgraded));

    pipeline = omitStage(pipeline, 'chunk');
    pipeline = reorderStages(pipeline, ['parse']);

    expect(activeStages(pipeline).map((stage) => stage.id)).toEqual(['parse']);
    expect(pipeline.stages.map((stage) => stage.id)).toContain('chunk');
    expect(pipeline.omittedStageIds).toContain('chunk');
  });
});

describe('runPipeline', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('emits lifecycle events and reports per-stage stats', async () => {
    const events = createEventBus();
    const received: string[] = [];
    events.on('pipeline:started', () => received.push('started'));
    events.on('pipeline:completed', () => received.push('completed'));
    events.on('pipeline:failed', () => received.push('failed'));

    const parse = defineStage({
      id: 'parse',
      version: '1',
      scope: 'document',
      run: async () => ({ text: 'a' }),
    });
    const summarize = defineStage({
      id: 'summarize',
      version: '1',
      scope: 'global',
      dependsOn: ['parse'],
      run: async () => 'done',
    });

    const report = await runPipeline({
      pipelineId: 'demo',
      stages: [asAnyStageDefinition(parse), asAnyStageDefinition(summarize)],
      documents: [{ id: 'd1' }, { id: 'd2' }],
      providers: createTestResolver(),
      events,
      workspace,
      concurrency: 2,
    });

    expect(received).toEqual(['started', 'completed']);
    expect(report.status).toBe('completed');
    expect(report.documents.total).toBe(2);
    expect(
      report.stages.find((stage) => stage.stageId === 'parse')?.processed,
    ).toBe(2);
  });

  it('reports progress after each completed work item', async () => {
    const updates: string[] = [];
    const stage = defineStage({
      id: 'parse',
      version: '1',
      scope: 'document',
      run: async () => ({ ok: true }),
    });

    await runPipeline({
      pipelineId: 'progress',
      stages: [asAnyStageDefinition(stage)],
      documents: [{ id: 'a' }, { id: 'b' }],
      providers: createTestResolver(),
      events: createEventBus(),
      workspace,
      onProgress: (update) => {
        updates.push(`${update.stageId}:${String(update.computed)}`);
      },
    });

    expect(updates).toEqual(['parse:1', 'parse:2']);
  });

  it('continues other documents when one fails with skip-document policy', async () => {
    const failOn = new Set(['bad']);
    const processed: string[] = [];

    const stage = defineStage({
      id: 'work',
      version: '1',
      scope: 'document',
      onError: 'skip-document',
      run: async (_ctx, _input, item) => {
        if (!item || item.kind !== 'document') {
          return;
        }
        if (failOn.has(item.documentId)) {
          throw new Error('boom');
        }
        processed.push(item.documentId);
      },
    });

    const report = await runPipeline({
      pipelineId: 'partial',
      stages: [asAnyStageDefinition(stage)],
      documents: [{ id: 'good' }, { id: 'bad' }, { id: 'also-good' }],
      providers: createTestResolver(),
      events: createEventBus(),
      workspace,
    });

    expect(processed).toEqual(['good', 'also-good']);
    expect(report.status).toBe('completed');
    expect(report.documents.failed).toBe(0);
    expect(report.documents.skipped).toBe(1);
    expect(report.stages[0]?.failed).toBe(0);
    expect(report.stages[0]?.skipped).toBe(1);
  });

  it('stops in-flight work when the run is cancelled', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const events = createEventBus();
    const lifecycle: string[] = [];
    events.on('pipeline:started', () => lifecycle.push('started'));
    events.on('pipeline:failed', () => lifecycle.push('failed'));

    const hang = defineStage({
      id: 'slow',
      version: '1',
      scope: 'document',
      run: async (ctx, _input, item) => {
        if (item?.kind !== 'document' || item.documentId !== 'blocker') {
          return;
        }
        await new Promise<void>((_resolve, reject) => {
          const onAbort = () => {
            reject(
              new KnowledgeGraphCancelledError(
                'Pipeline execution was cancelled.',
              ),
            );
          };
          ctx.signal.addEventListener('abort', onAbort, { once: true });
          setTimeout(() => {
            ctx.signal.removeEventListener('abort', onAbort);
            _resolve();
          }, 5_000);
        });
      },
    });

    const promise = runPipeline({
      pipelineId: 'cancel',
      stages: [asAnyStageDefinition(hang)],
      documents: [{ id: 'blocker' }, { id: 'peer' }],
      providers: createTestResolver(),
      events,
      workspace,
      signal: controller.signal,
      concurrency: 2,
    });

    controller.abort();
    await vi.runAllTimersAsync();

    const report = await promise;
    expect(lifecycle).toEqual(['started', 'failed']);
    expect(report.status).toBe('cancelled');
  });
});
