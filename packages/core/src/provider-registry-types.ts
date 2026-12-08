import type {
  Provider,
  ProviderHealthCheckResult,
  ProviderKind,
  ProviderLifecycleState,
  ProviderResolver,
  ProviderWorkspace,
  Logger,
} from '@caeher/knowledge-graph-contracts';
import type { EventBus } from '@caeher/knowledge-graph-event-system';

export type ProviderFactory<K extends ProviderKind> = () =>
  Provider<K> | Promise<Provider<K>>;

export interface ProviderInstanceRegistration<K extends ProviderKind> {
  readonly kind: K;
  readonly name: string;
  readonly provider: Provider<K>;
}

export interface ProviderFactoryRegistration<K extends ProviderKind> {
  readonly kind: K;
  readonly name: string;
  readonly factory: ProviderFactory<K>;
}

export type ProviderRegistration<K extends ProviderKind> =
  ProviderInstanceRegistration<K> | ProviderFactoryRegistration<K>;

export type ProviderCompositionStrategy = 'parallel';

export interface ProviderCompositionConfig {
  readonly names: readonly string[];
  readonly strategy?: ProviderCompositionStrategy | undefined;
}

export interface ProviderRegistryHealthEntry {
  readonly kind: ProviderKind;
  readonly name: string;
  readonly state: ProviderLifecycleState;
  readonly result: ProviderHealthCheckResult;
}

export interface ProviderRegistryHealthReport {
  readonly ok: boolean;
  readonly entries: readonly ProviderRegistryHealthEntry[];
}

export interface CreateProviderRegistryOptions {
  readonly logger?: Logger | undefined;
  readonly events?: EventBus | undefined;
  readonly workspace?: ProviderWorkspace | undefined;
}

export interface ProviderRegistry extends ProviderResolver {
  register<K extends ProviderKind>(registration: ProviderRegistration<K>): void;
  get<K extends ProviderKind>(kind: K, name?: string | undefined): Provider<K>;
  setDefault<K extends ProviderKind>(kind: K, name: string): void;
  getDefaultName<K extends ProviderKind>(kind: K): string | undefined;
  enable(kind: ProviderKind, name: string): void;
  disable(kind: ProviderKind, name: string): void;
  replace<K extends ProviderKind>(
    kind: K,
    name: string,
    registration: ProviderRegistration<K>,
  ): void;
  unregister(kind: ProviderKind, name: string): void;
  list(kind: ProviderKind): readonly string[];
  setFallbackChain(kind: ProviderKind, names: readonly string[]): void;
  getFallbackChain(kind: ProviderKind): readonly string[];
  runWithFallback<K extends ProviderKind, T>(
    kind: K,
    run: (provider: Provider<K>) => Promise<T> | T,
    options?: { readonly names?: readonly string[] | undefined } | undefined,
  ): Promise<T>;
  setComposition<K extends ProviderKind>(
    kind: K,
    config: ProviderCompositionConfig,
  ): void;
  runComposed<K extends ProviderKind, T>(
    kind: K,
    run: (provider: Provider<K>) => Promise<T> | T,
    merge: (results: readonly T[]) => T,
  ): Promise<T>;
  /**
   * Libera los providers inicializados que ya se retiraron con `unregister()` o
   * `replace()`, sin esperar a `dispose()`.
   */
  disposeRetired(): Promise<void>;
  initialize(): Promise<void>;
  dispose(): Promise<void>;
  healthCheck(): Promise<ProviderRegistryHealthReport>;
}
