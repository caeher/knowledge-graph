import type {
  Provider,
  ProviderInvocationLimits,
} from '@caeher/knowledge-graph-contracts';
import type { KnowledgeGraphError } from '@caeher/knowledge-graph-contracts';

export interface ProviderRetryPolicy {
  readonly maxAttempts: number;
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
  readonly jitterRatio: number;
}

export const DEFAULT_PROVIDER_RETRY_POLICY: ProviderRetryPolicy = {
  maxAttempts: 3,
  baseDelayMs: 250,
  maxDelayMs: 30_000,
  jitterRatio: 0.25,
};

export interface CreateProviderExecutorOptions {
  readonly defaultTimeoutMs?: number | undefined;
  readonly defaultRetry?: Partial<ProviderRetryPolicy> | false | undefined;
  readonly defaultLimits?: Partial<ProviderInvocationLimits> | undefined;
  readonly limitsForProvider?: (
    provider: Provider,
  ) => Partial<ProviderInvocationLimits> | undefined;
  readonly random?: (() => number) | undefined;
}

export interface ProviderExecutorRunOptions {
  readonly signal?: AbortSignal | undefined;
  readonly timeoutMs?: number | undefined;
  readonly retry?: Partial<ProviderRetryPolicy> | false | undefined;
  readonly limits?: Partial<ProviderInvocationLimits> | undefined;
  readonly tokens?: number | undefined;
}

export type ProviderBatchOutcome<T> =
  | { readonly status: 'fulfilled'; readonly value: T }
  | { readonly status: 'rejected'; readonly error: KnowledgeGraphError };

export interface ProviderBatchResult<T> {
  readonly outcomes: readonly ProviderBatchOutcome<T>[];
  readonly partial: boolean;
}

export interface ProviderExecutor {
  execute<T>(
    provider: Provider,
    operation: (signal: AbortSignal) => Promise<T>,
    options?: ProviderExecutorRunOptions | undefined,
  ): Promise<T>;

  executeBatch<TItem, TResult>(
    provider: Provider,
    items: readonly TItem[],
    operation: (
      batch: readonly TItem[],
      signal: AbortSignal,
    ) => Promise<readonly TResult[]>,
    options?: ProviderExecutorRunOptions | undefined,
  ): Promise<ProviderBatchResult<TResult>>;
}
