import type { ProviderContext } from './provider-context.js';

/**
 * Estados del ciclo de vida de un provider en el registro del núcleo.
 */
export type ProviderLifecycleState =
  'registered' | 'initializing' | 'ready' | 'failed' | 'disposed';

export type ProviderExecution = 'local' | 'remote';

export interface ProviderHealthCheckResult {
  readonly ok: boolean;
  readonly message?: string | undefined;
}

export type ProviderInitializeFn = (
  context: ProviderContext,
) => Promise<void> | void;

export type ProviderHealthCheckFn = (
  context: ProviderContext,
) => Promise<ProviderHealthCheckResult> | ProviderHealthCheckResult;

export type ProviderDisposeFn = (
  context: ProviderContext,
) => Promise<void> | void;
