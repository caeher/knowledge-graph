import type { CapabilityForKind, ProviderKind } from './provider-kinds.js';
import type {
  ProviderDisposeFn,
  ProviderHealthCheckFn,
  ProviderInitializeFn,
} from './provider-lifecycle.js';
import type { ProviderExecution } from './provider-lifecycle.js';

export interface Provider<K extends ProviderKind = ProviderKind> {
  readonly name: string;
  readonly version: string;
  readonly kind: K;
  readonly capabilities: readonly CapabilityForKind<K>[];
  readonly execution: ProviderExecution;
  readonly initialize?: ProviderInitializeFn | undefined;
  readonly healthCheck?: ProviderHealthCheckFn | undefined;
  readonly dispose?: ProviderDisposeFn | undefined;
}
