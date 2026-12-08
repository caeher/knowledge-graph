import type { ProviderResolver } from '@caeher/knowledge-graph-contracts';
import { createEventBus } from '@caeher/knowledge-graph-event-system';
import { createInMemoryCache } from '@caeher/knowledge-graph-storage-memory';
import { describe, expect, it, vi } from 'vitest';

import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';

import {
  buildStageResultCacheKey,
  hashProvidersForStage,
  hashStageCacheConfig,
  PIPELINE_STAGE_CACHE_NAMESPACE,
  readCachedStageOutput,
} from '../src/stage-cache.js';
import {
  asAnyStageDefinition,
  defineStage,
  runPipeline,
} from '../src/index.js';
import type { AnyStageDefinition } from '../src/types.js';

const workspace = { root: '/tmp/kg-cache-test' };

function createTestResolver(): ProviderResolver {
  return {
    resolve() {
      throw new Error('no providers in cache tests');
    },
  };
}

describe('pipeline stage cache', () => {
  it('reuses storable stage results when input and config are unchanged', async () => {
    const cache = createInMemoryCache();
    const parseRun = vi.fn(async () => ({ text: 'ok' }));
    const summarizeRun = vi.fn(async () => 'summary');

    const parse = defineStage({
      id: 'parse',
      version: '1',
      scope: 'document',
      run: parseRun,
    });
    const summarize = defineStage({
      id: 'summarize',
      version: '1',
      scope: 'global',
      dependsOn: ['parse'],
      run: summarizeRun,
    });

    const baseOptions = {
      pipelineId: 'cache-demo',
      stages: [asAnyStageDefinition(parse), asAnyStageDefinition(summarize)],
      documents: [{ id: 'd1' }],
      providers: createTestResolver(),
      events: createEventBus(),
      workspace,
      cache,
    };

    const first = await runPipeline(baseOptions);
    const second = await runPipeline(baseOptions);

    expect(parseRun).toHaveBeenCalledTimes(1);
    expect(summarizeRun).toHaveBeenCalledTimes(1);
    expect(
      first.stages.find((stage) => stage.stageId === 'parse')?.computed,
    ).toBe(1);
    expect(
      second.stages.find((stage) => stage.stageId === 'parse')?.reused,
    ).toBe(1);
    expect(second.stages.every((stage) => stage.computed === 0)).toBe(true);
  });

  it('reuses chained document stages when dependencies are cached', async () => {
    const cache = createInMemoryCache();
    const stepARun = vi.fn(async () => ({ a: 1 }));
    const stepBRun = vi.fn(async (_ctx, input) => {
      const bag = input as Record<string, { a: number } | undefined>;
      return { b: (bag['step-a']?.a ?? 0) + 1 };
    });

    const stepA = defineStage({
      id: 'step-a',
      version: '1',
      scope: 'document',
      run: stepARun,
    });
    const stepB = defineStage({
      id: 'step-b',
      version: '1',
      scope: 'document',
      dependsOn: ['step-a'],
      run: stepBRun,
    });

    const options = {
      pipelineId: 'chain-doc',
      stages: [asAnyStageDefinition(stepA), asAnyStageDefinition(stepB)],
      documents: [{ id: 'doc' }],
      providers: createTestResolver(),
      events: createEventBus(),
      workspace,
      cache,
    };

    await runPipeline(options);

    const stepBAny = asAnyStageDefinition(stepB);
    const stepAAny = asAnyStageDefinition(stepA);
    const configHash = await hashStageCacheConfig(stepBAny);
    const providersHash = await hashProvidersForStage(
      stepBAny,
      createTestResolver(),
    );
    const stagesById = new Map<string, AnyStageDefinition>([
      ['step-a', stepAAny],
      ['step-b', stepBAny],
    ]);
    const configHashesByStageId = new Map<string, string>([
      ['step-a', await hashStageCacheConfig(stepAAny)],
      ['step-b', configHash],
    ]);
    const cacheKey = await buildStageResultCacheKey({
      pipelineId: options.pipelineId,
      stage: stepBAny,
      stageInput: { 'step-a': { a: 1 } },
      item: { kind: 'document', documentId: 'doc' },
      providersHash,
      configHash,
      stagesById,
      configHashesByStageId,
    });
    const cached = await readCachedStageOutput(
      cache,
      cacheKey,
      PIPELINE_STAGE_CACHE_NAMESPACE,
      createTestProcessingContext(workspace.root),
    );
    expect(cached).toEqual({ b: 2 });

    const second = await runPipeline(options);

    expect(stepARun).toHaveBeenCalledTimes(1);
    expect(stepBRun).toHaveBeenCalledTimes(1);
    expect(
      second.stages.find((stage) => stage.stageId === 'step-b')?.reused,
    ).toBe(1);
  });

  it('recomputes a stage and dependents when cacheConfig changes', async () => {
    const cache = createInMemoryCache();
    const stepARun = vi.fn(async () => ({ a: 1 }));
    const stepBRun = vi.fn(async (_ctx, input) => {
      const bag = input as Record<string, { a: number } | undefined>;
      return { b: (bag['step-a']?.a ?? 0) + 1 };
    });
    const stepCRun = vi.fn(async (_ctx, input) => {
      const bag = input as Record<string, { b: number } | undefined>;
      return { c: (bag['step-b']?.b ?? 0) + 1 };
    });

    const stepA = defineStage({
      id: 'step-a',
      version: '1',
      scope: 'document',
      run: stepARun,
    });

    let configVersion = 1;
    const stepC = defineStage({
      id: 'step-c',
      version: '1',
      scope: 'document',
      dependsOn: ['step-b'],
      run: stepCRun,
    });

    const runOnce = async () =>
      runPipeline({
        pipelineId: 'config-invalidation',
        stages: [
          asAnyStageDefinition(stepA),
          asAnyStageDefinition(
            defineStage({
              id: 'step-b',
              version: '1',
              scope: 'document',
              dependsOn: ['step-a'],
              cacheConfig: { version: configVersion },
              run: stepBRun,
            }),
          ),
          asAnyStageDefinition(stepC),
        ],
        documents: [{ id: 'doc' }],
        providers: createTestResolver(),
        events: createEventBus(),
        workspace,
        cache,
      });

    await runOnce();
    await runOnce();

    expect(stepARun).toHaveBeenCalledTimes(1);
    expect(stepBRun).toHaveBeenCalledTimes(1);
    expect(stepCRun).toHaveBeenCalledTimes(1);

    configVersion = 2;
    const afterConfigChange = await runOnce();

    expect(stepARun).toHaveBeenCalledTimes(1);
    expect(stepBRun).toHaveBeenCalledTimes(2);
    expect(stepCRun).toHaveBeenCalledTimes(2);

    const statsA = afterConfigChange.stages.find(
      (stage) => stage.stageId === 'step-a',
    );
    const statsB = afterConfigChange.stages.find(
      (stage) => stage.stageId === 'step-b',
    );
    const statsC = afterConfigChange.stages.find(
      (stage) => stage.stageId === 'step-c',
    );

    expect(statsA?.reused).toBe(1);
    expect(statsA?.computed).toBe(0);
    expect(statsB?.computed).toBe(1);
    expect(statsC?.computed).toBe(1);
  });

  it('always executes non-storable stages', async () => {
    const cache = createInMemoryCache();
    const volatileRun = vi.fn(async () => ({ fresh: true }));

    const volatile = defineStage({
      id: 'volatile',
      version: '1',
      scope: 'document',
      storable: false,
      run: volatileRun,
    });

    const options = {
      pipelineId: 'non-storable',
      stages: [asAnyStageDefinition(volatile)],
      documents: [{ id: 'd1' }],
      providers: createTestResolver(),
      events: createEventBus(),
      workspace,
      cache,
    };

    await runPipeline(options);
    await runPipeline(options);

    expect(volatileRun).toHaveBeenCalledTimes(2);
  });

  it('honors forceExecution from a given stage downstream', async () => {
    const cache = createInMemoryCache();
    const firstRun = vi.fn(async () => 1);
    const secondRun = vi.fn(async (_ctx, input: { first?: number }) => ({
      value: (input.first ?? 0) + 1,
    }));

    const first = defineStage({
      id: 'first',
      version: '1',
      scope: 'document',
      run: firstRun,
    });
    const second = defineStage({
      id: 'second',
      version: '1',
      scope: 'document',
      dependsOn: ['first'],
      run: secondRun,
    });

    const base = {
      pipelineId: 'force-from',
      stages: [asAnyStageDefinition(first), asAnyStageDefinition(second)],
      documents: [{ id: 'd1' }],
      providers: createTestResolver(),
      events: createEventBus(),
      workspace,
      cache,
    };

    await runPipeline(base);
    await runPipeline({
      ...base,
      forceExecution: { fromStageId: 'second' },
    });

    expect(firstRun).toHaveBeenCalledTimes(1);
    expect(secondRun).toHaveBeenCalledTimes(2);
  });
});
