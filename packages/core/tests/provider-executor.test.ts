import {
  KnowledgeGraphCancelledError,
  KnowledgeGraphProviderError,
  KnowledgeGraphValidationError,
  createRateLimitProviderError,
  type Provider,
} from '@caeher/knowledge-graph-contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createProviderExecutor } from '../src/index.js';

function demoProvider(name = 'demo'): Provider {
  return {
    name,
    version: '1.0.0',
    kind: 'llm',
    execution: 'remote',
    capabilities: ['batch'],
  };
}

describe('createProviderExecutor', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not retry validation errors but retries rate limits with Retry-After', async () => {
    vi.useFakeTimers();

    const executor = createProviderExecutor({
      defaultRetry: {
        maxAttempts: 4,
        baseDelayMs: 100,
        maxDelayMs: 1_000,
        jitterRatio: 0,
      },
      random: () => 0,
    });

    const validationAttempts = vi.fn(async () => {
      throw new KnowledgeGraphValidationError([
        { path: 'input', reason: 'invalid' },
      ]);
    });

    await expect(
      executor.execute(demoProvider(), validationAttempts, { retry: false }),
    ).rejects.toBeInstanceOf(KnowledgeGraphValidationError);
    expect(validationAttempts).toHaveBeenCalledTimes(1);

    let rateCalls = 0;
    const operation = vi.fn(async () => {
      rateCalls += 1;
      if (rateCalls < 3) {
        throw createRateLimitProviderError('Too many requests', 200);
      }
      return 'ok';
    });

    const promise = executor.execute(demoProvider(), operation);
    await vi.advanceTimersByTimeAsync(500);
    await expect(promise).resolves.toBe('ok');
    expect(operation).toHaveBeenCalledTimes(3);
  });

  it('cancels queued and in-flight operations', async () => {
    vi.useFakeTimers();

    const controller = new AbortController();
    const executor = createProviderExecutor({
      defaultLimits: { maxConcurrent: 1 },
    });

    let firstStarted: (() => void) | undefined;
    const firstGate = new Promise<void>((resolve) => {
      firstStarted = resolve;
    });

    const first = vi.fn(async (signal: AbortSignal) => {
      firstStarted?.();
      await new Promise<void>((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          reject(
            new KnowledgeGraphCancelledError(
              'Provider operation was cancelled.',
            ),
          );
        });
      });
      return 'first';
    });

    const second = vi.fn(async () => 'second');

    const firstPromise = executor.execute(demoProvider(), first, {
      signal: controller.signal,
    });
    await firstGate;

    const secondPromise = executor.execute(demoProvider(), second, {
      signal: controller.signal,
    });

    controller.abort();
    await expect(firstPromise).rejects.toMatchObject({ code: 'cancelled' });
    await expect(secondPromise).rejects.toMatchObject({ code: 'cancelled' });
    expect(second).not.toHaveBeenCalled();
  });

  it('isolates batch failures while keeping successful batch items', async () => {
    const provider = demoProvider('batch');
    const executor = createProviderExecutor({
      defaultLimits: { maxBatchSize: 2 },
      defaultRetry: false,
    });

    const items = ['a', 'b', 'c', 'd'] as const;
    let batchIndex = 0;

    const result = await executor.executeBatch(
      provider,
      items,
      async (batch) => {
        batchIndex += 1;
        if (batchIndex === 2) {
          throw new KnowledgeGraphProviderError('batch two failed', {
            retryable: false,
          });
        }
        return batch.map((item) => item.toUpperCase());
      },
    );

    expect(result.partial).toBe(true);
    expect(result.outcomes).toHaveLength(4);
    expect(result.outcomes[0]).toEqual({ status: 'fulfilled', value: 'A' });
    expect(result.outcomes[1]).toEqual({ status: 'fulfilled', value: 'B' });
    expect(result.outcomes[2]).toMatchObject({
      status: 'rejected',
      error: expect.objectContaining({ message: 'batch two failed' }),
    });
    expect(result.outcomes[3]).toMatchObject({
      status: 'rejected',
      error: expect.objectContaining({ message: 'batch two failed' }),
    });
  });

  it('wraps unexpected throws as KnowledgeGraphProviderError', async () => {
    const executor = createProviderExecutor({ defaultRetry: false });

    await expect(
      executor.execute(demoProvider(), async () => {
        throw 'boom';
      }),
    ).rejects.toMatchObject({
      code: 'provider',
      message: expect.stringContaining('non-error'),
    });
  });

  it('applies per-call timeouts', async () => {
    const executor = createProviderExecutor({ defaultRetry: false });

    await expect(
      executor.execute(
        demoProvider(),
        async (signal) => {
          await new Promise<void>((_resolve, reject) => {
            const timer = setTimeout(() => _resolve(), 500);
            signal.addEventListener('abort', () => {
              clearTimeout(timer);
              reject(signal.reason);
            });
          });
          return 'late';
        },
        { timeoutMs: 20 },
      ),
    ).rejects.toMatchObject({ code: 'timeout' });
  });
});
