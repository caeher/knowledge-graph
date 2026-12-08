import {
  KnowledgeGraphCancelledError,
  KnowledgeGraphProviderError,
  KnowledgeGraphTimeoutError,
  KnowledgeGraphValidationError,
  isKnowledgeGraphError,
  normalizeProviderInvocationLimits,
  readRetryAfterMs,
  type KnowledgeGraphError,
  type Provider,
  type ProviderInvocationLimits,
} from '@caeher/knowledge-graph-contracts';

import type {
  CreateProviderExecutorOptions,
  ProviderBatchOutcome,
  ProviderExecutor,
  ProviderExecutorRunOptions,
  ProviderRetryPolicy,
} from './provider-executor-types.js';
import { DEFAULT_PROVIDER_RETRY_POLICY } from './provider-executor-types.js';

function providerLaneKey(provider: Provider): string {
  return `${provider.kind}\0${provider.name}`;
}

function toKnowledgeGraphError(
  error: unknown,
  provider: Provider,
): KnowledgeGraphError {
  if (isKnowledgeGraphError(error)) {
    return error;
  }
  if (error instanceof Error) {
    return new KnowledgeGraphProviderError(error.message, {
      cause: error,
      context: { provider: provider.name, kind: provider.kind },
    });
  }
  return new KnowledgeGraphProviderError(
    `Provider "${provider.name}" failed with a non-error value.`,
    { cause: error, context: { provider: provider.name, kind: provider.kind } },
  );
}

function mergeAbortSignals(
  signals: readonly (AbortSignal | undefined)[],
): AbortSignal {
  const active = signals.filter(
    (signal): signal is AbortSignal => signal !== undefined,
  );
  return AbortSignal.any(active);
}

function assertNotAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new KnowledgeGraphCancelledError('Provider operation was cancelled.');
  }
}

function resolveRetryPolicy(
  base: ProviderRetryPolicy | undefined,
  override?: Partial<ProviderRetryPolicy> | false | undefined,
): ProviderRetryPolicy | undefined {
  if (override === false) {
    return undefined;
  }
  if (override === undefined) {
    return base;
  }
  if (base === undefined) {
    return { ...DEFAULT_PROVIDER_RETRY_POLICY, ...override };
  }
  return { ...base, ...override };
}

function computeRetryDelayMs(
  attempt: number,
  policy: ProviderRetryPolicy,
  retryAfterMs: number | undefined,
  random: () => number,
): number {
  if (retryAfterMs !== undefined) {
    return retryAfterMs;
  }
  const exponential = Math.min(
    policy.maxDelayMs,
    policy.baseDelayMs * 2 ** Math.max(0, attempt - 1),
  );
  const jitterSpan = exponential * policy.jitterRatio;
  const jitter = jitterSpan > 0 ? random() * jitterSpan : 0;
  return Math.ceil(exponential + jitter);
}

function isRetryableFailure(error: unknown): boolean {
  return isKnowledgeGraphError(error) && error.retryable;
}

function delayFor(ms: number, signal: AbortSignal): Promise<void> {
  assertNotAborted(signal);
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);

    const onAbort = (): void => {
      clearTimeout(timer);
      cleanup();
      reject(
        new KnowledgeGraphCancelledError('Provider operation was cancelled.'),
      );
    };

    const cleanup = (): void => {
      signal.removeEventListener('abort', onAbort);
    };

    signal.addEventListener('abort', onAbort);
  });
}

async function withCallTimeout<T>(
  timeoutMs: number | undefined,
  signal: AbortSignal,
  provider: Provider,
  operation: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  if (timeoutMs === undefined) {
    return operation(signal);
  }

  const timeoutMessage = `Provider "${provider.name}" call timed out after ${String(timeoutMs)}ms.`;
  const timeoutController = new AbortController();
  const combined = mergeAbortSignals([signal, timeoutController.signal]);
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      // Rechazar antes de abortar: si no, la cancelación del provider ganaría la carrera.
      const timeoutError = new KnowledgeGraphTimeoutError(timeoutMessage);
      reject(timeoutError);
      timeoutController.abort(timeoutError);
    }, timeoutMs);
  });

  try {
    return await Promise.race([operation(combined), timeoutPromise]);
  } catch (error) {
    if (signal.aborted && !(error instanceof KnowledgeGraphTimeoutError)) {
      throw new KnowledgeGraphCancelledError(
        'Provider operation was cancelled.',
        {
          cause: error,
        },
      );
    }
    throw error;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

interface QueueTask {
  readonly signal: AbortSignal;
  readonly tokens: number;
  readonly run: () => Promise<void>;
  readonly reject: (error: unknown) => void;
  readonly onAbort: () => void;
}

class ProviderLane {
  private readonly limits: ProviderInvocationLimits;
  private active = 0;
  private readonly queue: QueueTask[] = [];
  private readonly requestTimestamps: number[] = [];
  private readonly tokenBuckets: {
    readonly at: number;
    readonly tokens: number;
  }[] = [];

  constructor(limits: ProviderInvocationLimits) {
    this.limits = limits;
  }

  schedule<T>(
    signal: AbortSignal,
    tokens: number,
    run: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    assertNotAborted(signal);

    return new Promise<T>((resolve, reject) => {
      const onAbort = (): void => {
        const index = this.queue.findIndex(
          (entry) => entry.reject === wrappedReject,
        );
        if (index >= 0) {
          const [removed] = this.queue.splice(index, 1);
          removed?.signal.removeEventListener('abort', removed.onAbort);
        }
        reject(
          new KnowledgeGraphCancelledError('Provider operation was cancelled.'),
        );
      };

      const wrappedReject = reject;

      const task: QueueTask = {
        signal,
        tokens,
        reject: wrappedReject,
        onAbort,
        run: async () => {
          try {
            const result = await run(signal);
            resolve(result);
          } catch (error) {
            reject(error);
          } finally {
            signal.removeEventListener('abort', onAbort);
          }
        },
      };

      signal.addEventListener('abort', onAbort);
      this.queue.push(task);
      void this.drain();
    });
  }

  private async drain(): Promise<void> {
    while (this.queue.length > 0) {
      const maxConcurrent = this.limits.maxConcurrent;
      if (maxConcurrent !== undefined && this.active >= maxConcurrent) {
        return;
      }

      const task = this.queue.shift();
      if (task === undefined) {
        return;
      }

      if (task.signal.aborted) {
        task.signal.removeEventListener('abort', task.onAbort);
        task.reject(
          new KnowledgeGraphCancelledError('Provider operation was cancelled.'),
        );
        continue;
      }

      // Reservar el hueco antes de esperar; otro drain() podría superar el máximo.
      this.active += 1;
      try {
        await this.awaitRateLimits(task.tokens, task.signal);
      } catch (error) {
        this.active -= 1;
        task.signal.removeEventListener('abort', task.onAbort);
        task.reject(error);
        continue;
      }

      void task
        .run()
        .catch(() => undefined)
        .finally(() => {
          this.active -= 1;
          void this.drain();
        });
    }
  }

  private pruneWindow(now: number): void {
    const windowStart = now - 60_000;
    while (
      this.requestTimestamps.length > 0 &&
      (this.requestTimestamps[0] ?? 0) < windowStart
    ) {
      this.requestTimestamps.shift();
    }
    while (
      this.tokenBuckets.length > 0 &&
      (this.tokenBuckets[0]?.at ?? 0) < windowStart
    ) {
      this.tokenBuckets.shift();
    }
  }

  private async awaitRateLimits(
    requestedTokens: number,
    signal: AbortSignal,
  ): Promise<void> {
    const rpm = this.limits.requestsPerMinute;
    const tpm = this.limits.tokensPerMinute;
    // Una llamada mayor que la cuota consume la ventana completa en vez de esperar siempre.
    const tokens =
      tpm === undefined ? requestedTokens : Math.min(requestedTokens, tpm);

    if (rpm === undefined && tpm === undefined) {
      return;
    }

    for (;;) {
      assertNotAborted(signal);
      const now = Date.now();
      this.pruneWindow(now);

      let delayMs = 0;

      if (rpm !== undefined && this.requestTimestamps.length >= rpm) {
        const oldest = this.requestTimestamps[0] ?? now;
        delayMs = Math.max(delayMs, oldest + 60_000 - now);
      }

      if (tpm !== undefined && tokens > 0) {
        const used = this.tokenBuckets.reduce(
          (sum, entry) => sum + entry.tokens,
          0,
        );
        if (used + tokens > tpm) {
          const oldest = this.tokenBuckets[0]?.at ?? now;
          delayMs = Math.max(delayMs, oldest + 60_000 - now);
        }
      }

      if (delayMs <= 0) {
        this.requestTimestamps.push(now);
        if (tokens > 0) {
          this.tokenBuckets.push({ at: now, tokens });
        }
        return;
      }

      await delayFor(delayMs + 1, signal);
    }
  }
}

function sliceBatches<T>(items: readonly T[], batchSize: number): T[][] {
  const batches: T[][] = [];
  for (let index = 0; index < items.length; index += batchSize) {
    batches.push(items.slice(index, index + batchSize));
  }
  return batches;
}

export function createProviderExecutor(
  options: CreateProviderExecutorOptions = {},
): ProviderExecutor {
  const defaultTimeoutMs = options.defaultTimeoutMs ?? 60_000;
  const defaultRetry: ProviderRetryPolicy | undefined =
    options.defaultRetry === false
      ? undefined
      : {
          ...DEFAULT_PROVIDER_RETRY_POLICY,
          ...options.defaultRetry,
        };
  const defaultLimits = normalizeProviderInvocationLimits(
    options.defaultLimits,
  );
  const random = options.random ?? Math.random;
  const lanes = new Map<string, ProviderLane>();

  function laneFor(
    provider: Provider,
    overrides?: Partial<ProviderInvocationLimits> | undefined,
  ): ProviderLane {
    const merged = normalizeProviderInvocationLimits({
      ...defaultLimits,
      ...options.limitsForProvider?.(provider),
      ...overrides,
    });
    const key = `${providerLaneKey(provider)}\0${JSON.stringify(merged)}`;
    const existing = lanes.get(key);
    if (existing !== undefined) {
      return existing;
    }
    const lane = new ProviderLane(merged);
    lanes.set(key, lane);
    return lane;
  }

  async function executeWithRetry<T>(
    provider: Provider,
    operation: (signal: AbortSignal) => Promise<T>,
    runOptions: ProviderExecutorRunOptions | undefined,
  ): Promise<T> {
    const signal = runOptions?.signal ?? new AbortController().signal;
    const retryPolicy = resolveRetryPolicy(defaultRetry, runOptions?.retry);
    const timeoutMs = runOptions?.timeoutMs ?? defaultTimeoutMs;
    const tokens = runOptions?.tokens ?? 0;

    const lane = laneFor(provider, runOptions?.limits);

    const invokeOnce = async (): Promise<T> => {
      return lane.schedule(signal, tokens, async (activeSignal) => {
        return withCallTimeout(timeoutMs, activeSignal, provider, operation);
      });
    };

    if (retryPolicy === undefined) {
      try {
        return await invokeOnce();
      } catch (error) {
        throw toKnowledgeGraphError(error, provider);
      }
    }

    let attempt = 0;
    for (;;) {
      attempt += 1;
      try {
        return await invokeOnce();
      } catch (error) {
        const normalized = toKnowledgeGraphError(error, provider);

        if (
          attempt >= retryPolicy.maxAttempts ||
          !isRetryableFailure(normalized) ||
          normalized instanceof KnowledgeGraphValidationError
        ) {
          throw normalized;
        }

        const delayMs = computeRetryDelayMs(
          attempt,
          retryPolicy,
          readRetryAfterMs(normalized.context),
          random,
        );
        await delayFor(delayMs, signal);
      }
    }
  }

  const executor: ProviderExecutor = {
    execute(provider, operation, runOptions) {
      return executeWithRetry(provider, operation, runOptions);
    },

    async executeBatch(provider, items, operation, runOptions) {
      const limits = normalizeProviderInvocationLimits({
        ...defaultLimits,
        ...options.limitsForProvider?.(provider),
        ...runOptions?.limits,
      });
      const batchSize = limits.maxBatchSize ?? items.length;
      const batches = sliceBatches(items, batchSize);

      type BatchResult = Awaited<ReturnType<typeof operation>>[number];

      const resolvedOutcomes: ProviderBatchOutcome<BatchResult>[] = [];
      const signal = runOptions?.signal;

      for (const batch of batches) {
        if (signal?.aborted) {
          const cancelled = new KnowledgeGraphCancelledError(
            'Provider operation was cancelled.',
          );
          for (let index = 0; index < batch.length; index += 1) {
            resolvedOutcomes.push({ status: 'rejected', error: cancelled });
          }
          continue;
        }

        try {
          const batchValues = await executeWithRetry(
            provider,
            (activeSignal) => operation(batch, activeSignal),
            runOptions,
          );

          if (batchValues.length !== batch.length) {
            throw new KnowledgeGraphProviderError(
              `Provider "${provider.name}" batch returned ${String(batchValues.length)} results for ${String(batch.length)} inputs.`,
              {
                context: {
                  provider: provider.name,
                  kind: provider.kind,
                  expected: batch.length,
                  received: batchValues.length,
                },
              },
            );
          }

          for (const value of batchValues) {
            resolvedOutcomes.push({ status: 'fulfilled', value });
          }
        } catch (error) {
          const normalized = toKnowledgeGraphError(error, provider);
          for (let index = 0; index < batch.length; index += 1) {
            resolvedOutcomes.push({
              status: 'rejected',
              error: normalized,
            });
          }
        }
      }

      const partial = resolvedOutcomes.some(
        (outcome) => outcome.status === 'rejected',
      );

      return {
        outcomes: resolvedOutcomes,
        partial,
      };
    },
  };

  return executor;
}
