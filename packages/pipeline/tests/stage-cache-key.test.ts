import { describe, expect, it } from 'vitest';

import { asAnyStageDefinition, defineStage } from '../src/index.js';
import type { AnyStageDefinition } from '../src/types.js';
import { StageArtifactStore } from '../src/stage-artifacts.js';
import {
  buildStageResultCacheKey,
  hashStageCacheConfig,
} from '../src/stage-cache.js';

describe('buildStageResultCacheKey', () => {
  it('matches keys for live and deserialized dependency outputs', async () => {
    const stepA = defineStage({
      id: 'step-a',
      version: '1',
      scope: 'document',
      run: async () => ({ a: 1 }),
    });
    const stage = defineStage({
      id: 'step-b',
      version: '1',
      scope: 'document',
      dependsOn: ['step-a'],
      run: async () => ({ b: 2 }),
    });

    const liveStore = new StageArtifactStore();
    liveStore.setDocument('step-a', 'doc', { a: 1 });
    const liveInput = liveStore.buildInput(['step-a'], 'document', 'doc');

    const cachedStore = new StageArtifactStore();
    cachedStore.setDocument(
      'step-a',
      'doc',
      JSON.parse(JSON.stringify({ a: 1 })),
    );
    const cachedInput = cachedStore.buildInput(['step-a'], 'document', 'doc');

    const stageAny = asAnyStageDefinition(stage);
    const stepAAny = asAnyStageDefinition(stepA);
    const configHash = await hashStageCacheConfig(stageAny);
    const providersHash = await sha256Constant();
    const stagesById = new Map<string, AnyStageDefinition>([
      ['step-a', stepAAny],
      ['step-b', stageAny],
    ]);
    const configHashesByStageId = new Map<string, string>([
      ['step-a', await hashStageCacheConfig(stepAAny)],
      ['step-b', configHash],
    ]);

    const liveKey = await buildStageResultCacheKey({
      pipelineId: 'p',
      stage: stageAny,
      stageInput: liveInput,
      item: { kind: 'document', documentId: 'doc' },
      providersHash,
      configHash,
      stagesById,
      configHashesByStageId,
    });
    const cachedKey = await buildStageResultCacheKey({
      pipelineId: 'p',
      stage: stageAny,
      stageInput: cachedInput,
      item: { kind: 'document', documentId: 'doc' },
      providersHash,
      configHash,
      stagesById,
      configHashesByStageId,
    });

    expect(liveKey).toBe(cachedKey);
  });
});

async function sha256Constant(): Promise<string> {
  const { sha256Hex } = await import('../src/digest.js');
  return sha256Hex('providers');
}
