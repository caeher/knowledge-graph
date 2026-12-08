import type { ProviderResolver } from '@caeher/knowledge-graph-contracts';
import { createEventBus } from '@caeher/knowledge-graph-event-system';
import { createInMemoryCache } from '@caeher/knowledge-graph-storage-memory';
import { describe, expect, it, vi } from 'vitest';

import {
  asAnyStageDefinition,
  defineStage,
  runPipeline,
} from '../src/index.js';

const workspace = { root: '/tmp/kg-chunk-incremental' };

function createTestResolver(): ProviderResolver {
  return {
    resolve() {
      throw new Error('no providers in chunk incremental tests');
    },
  };
}

describe('pipeline chunk incremental processing', () => {
  it('solo recomputa los chunks cuyo contenido cambió', async () => {
    const cache = createInMemoryCache();
    const chunkRun = vi.fn(async (_ctx, input: { source?: string }) => {
      const parts = (input.source ?? '').split('|');
      return {
        chunking: {
          chunks: parts.map((text, index) => ({
            id: `c${String(index)}`,
            text,
          })),
        },
      };
    });
    const expensiveRun = vi.fn(async (_ctx, _input, item) => {
      return { chunkId: item && 'chunkId' in item ? item.chunkId : '' };
    });

    const chunk = defineStage({
      id: 'chunk',
      version: '1',
      scope: 'document',
      run: chunkRun,
    });
    const expensive = defineStage({
      id: 'embed',
      version: '1',
      scope: 'chunk',
      dependsOn: ['chunk'],
      run: expensiveRun,
    });

    const runOnce = (source: string) =>
      runPipeline({
        pipelineId: 'chunk-incremental',
        stages: [asAnyStageDefinition(chunk), asAnyStageDefinition(expensive)],
        documents: [{ id: 'doc', data: { source }, contentHash: source }],
        providers: createTestResolver(),
        events: createEventBus(),
        workspace,
        cache,
      });

    const first = await runOnce('alpha|beta');
    expect(expensiveRun).toHaveBeenCalledTimes(2);
    expect(
      first.stages.find((stage) => stage.stageId === 'embed')?.computed,
    ).toBe(2);

    expensiveRun.mockClear();
    const second = await runOnce('alpha|gamma');
    expect(expensiveRun).toHaveBeenCalledTimes(1);
    expect(expensiveRun.mock.calls[0]?.[2]).toMatchObject({ chunkId: 'c1' });
    expect(
      second.stages.find((stage) => stage.stageId === 'embed')?.reused,
    ).toBe(1);
    expect(
      second.stages.find((stage) => stage.stageId === 'embed')?.computed,
    ).toBe(1);
  });
});
