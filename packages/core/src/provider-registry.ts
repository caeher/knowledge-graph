import {
  assertEmbeddingVectorSpacesCompatible,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphNotFoundError,
  KnowledgeGraphProviderError,
  isKnowledgeGraphError,
  requireEmbeddingVectorSpace,
  type Provider,
  type ProviderContext,
  type ProviderHealthCheckResult,
  type ProviderKind,
  type ProviderLifecycleState,
  type ProviderResolver,
} from '@caeher/knowledge-graph-contracts';
import type { EventBus } from '@caeher/knowledge-graph-event-system';
import { createNoopLogger } from './noop-logger.js';
import { toProviderLogger } from './provider-logger.js';
import type {
  CreateProviderRegistryOptions,
  ProviderCompositionConfig,
  ProviderFactory,
  ProviderRegistry,
  ProviderRegistryHealthEntry,
  ProviderRegistryHealthReport,
  ProviderRegistration,
} from './provider-registry-types.js';

type RegistryEntry<K extends ProviderKind = ProviderKind> = {
  readonly kind: K;
  readonly name: string;
  factory?: ProviderFactory<K> | undefined;
  provider?: Provider<K>;
  enabled: boolean;
  state: ProviderLifecycleState;
  registrationEmitted: boolean;
};

function registrationKey(kind: ProviderKind, name: string): string {
  return `${kind}\0${name}`;
}

function assertProviderKindMatches<K extends ProviderKind>(
  kind: K,
  name: string,
  provider: Provider<K>,
): void {
  if (provider.kind !== kind) {
    throw new KnowledgeGraphConfigurationError(
      `Provider "${provider.name}" declares kind "${String(provider.kind)}" but was registered under "${String(kind)}".`,
      {
        context: { expectedKind: kind, actualKind: provider.kind, name },
      },
    );
  }
}

function assertProviderMatchesRegistration<K extends ProviderKind>(
  kind: K,
  name: string,
  provider: Provider<K>,
): void {
  assertProviderKindMatches(kind, name, provider);
  if (provider.name !== name) {
    throw new KnowledgeGraphConfigurationError(
      `Provider name "${provider.name}" does not match registration name "${name}".`,
      { context: { name, providerName: provider.name } },
    );
  }
}

function isFactoryRegistration<K extends ProviderKind>(
  registration: ProviderRegistration<K>,
): registration is Extract<
  ProviderRegistration<K>,
  { factory: ProviderFactory<K> }
> {
  return 'factory' in registration;
}

function toProviderError(error: unknown, provider: Provider): Error {
  if (error instanceof Error) {
    return error;
  }
  return new KnowledgeGraphProviderError(
    `Provider "${provider.name}" failed with a non-error value.`,
    { cause: error, context: { provider: provider.name, kind: provider.kind } },
  );
}

function isFallbackEligible(error: unknown): boolean {
  return isKnowledgeGraphError(error) && error.retryable;
}

export function createProviderRegistry(
  options: CreateProviderRegistryOptions = {},
): ProviderRegistry {
  const logger = options.logger ?? createNoopLogger();
  const providerLogger = toProviderLogger(logger);
  const events: EventBus | undefined = options.events;

  const entries = new Map<string, RegistryEntry>();
  const defaultNames = new Map<ProviderKind, string>();
  const fallbackChains = new Map<ProviderKind, readonly string[]>();
  const compositions = new Map<ProviderKind, ProviderCompositionConfig>();
  /** Providers inicializados que se retiraron del registro y aún deben liberarse. */
  const retired: Provider[] = [];
  let initializing: Promise<void> | undefined;

  const resolver: ProviderResolver = {
    resolve(kind, name) {
      return registry.get(kind, name);
    },
  };

  const context: ProviderContext = {
    logger: providerLogger,
    events: {
      emit: (eventType, payload) => {
        events?.emit(
          eventType as Parameters<EventBus['emit']>[0],
          payload as Parameters<EventBus['emit']>[1],
        );
      },
    },
    providers: resolver,
  };

  function getEntry(kind: ProviderKind, name: string): RegistryEntry {
    const entry = entries.get(registrationKey(kind, name));
    if (entry === undefined) {
      throw new KnowledgeGraphNotFoundError(
        `No provider registered for kind "${String(kind)}" with name "${name}".`,
        { context: { kind, name } },
      );
    }
    return entry;
  }

  async function materializeEntry<K extends ProviderKind>(
    entry: RegistryEntry<K>,
  ): Promise<Provider<K>> {
    if (entry.provider !== undefined) {
      return entry.provider;
    }
    if (entry.factory === undefined) {
      throw new KnowledgeGraphConfigurationError(
        `Provider "${entry.name}" (${String(entry.kind)}) has no instance or factory.`,
        { context: { kind: entry.kind, name: entry.name } },
      );
    }
    const created = await entry.factory();
    // El nombre de una factoría es el del registro; el provider puede llamarse de otro modo.
    assertProviderKindMatches(entry.kind, entry.name, created);
    entry.provider = created;
    if (!entry.registrationEmitted) {
      events?.emit('provider:registered', { provider: created });
      entry.registrationEmitted = true;
    }
    return created;
  }

  const usable = new Map<RegistryEntry, Promise<void>>();

  /** Materializa e inicializa un provider que todavía no pasó por `initialize()`. */
  async function ensureUsable<K extends ProviderKind>(
    entry: RegistryEntry<K>,
  ): Promise<Provider<K>> {
    const key = entry as unknown as RegistryEntry;
    let pending = usable.get(key);
    if (pending === undefined) {
      pending = (async () => {
        const provider = await materializeEntry(entry);
        if (entry.state !== 'registered' && entry.state !== 'failed') {
          return;
        }
        try {
          entry.state = 'initializing';
          await provider.initialize?.(context);
          entry.state = 'ready';
        } catch (error) {
          entry.state = 'failed';
          throw error;
        }
        emitProviderInitialized(provider);
      })();
      usable.set(key, pending);
    }
    try {
      await pending;
    } finally {
      usable.delete(key);
    }
    return entry.provider as Provider<K>;
  }

  async function disposeProvider(
    provider: Provider,
    errors: Error[],
  ): Promise<void> {
    try {
      await provider.dispose?.(context);
    } catch (error) {
      const normalized = toProviderError(error, provider);
      emitProviderError(provider, normalized);
      errors.push(normalized);
    }
  }

  async function disposeAllRetired(errors: Error[]): Promise<void> {
    for (const provider of retired.splice(0).reverse()) {
      await disposeProvider(provider, errors);
    }
  }

  /** Un fallo no impide liberar el resto, pero tampoco se oculta. */
  function throwDisposeErrors(errors: readonly Error[]): void {
    if (errors.length === 1) {
      throw errors[0]!;
    }
    if (errors.length > 1) {
      throw new KnowledgeGraphProviderError(
        `${String(errors.length)} providers failed to dispose.`,
        { cause: new AggregateError(errors) },
      );
    }
  }

  function createEntry<K extends ProviderKind>(
    registration: ProviderRegistration<K>,
  ): RegistryEntry<K> {
    const { kind, name } = registration;
    const entry: RegistryEntry<K> = {
      kind,
      name,
      enabled: true,
      state: 'registered',
      registrationEmitted: false,
    };
    if (isFactoryRegistration(registration)) {
      entry.factory = registration.factory;
    } else {
      assertProviderMatchesRegistration(kind, name, registration.provider);
      entry.provider = registration.provider;
    }
    return entry;
  }

  function storeEntry(entry: RegistryEntry): void {
    entries.set(registrationKey(entry.kind, entry.name), entry);
    if (entry.provider !== undefined) {
      entry.registrationEmitted = true;
      events?.emit('provider:registered', { provider: entry.provider });
    }
  }

  function retire(entry: RegistryEntry): void {
    if (entry.state === 'ready' && entry.provider !== undefined) {
      retired.push(entry.provider);
    }
    entry.state = 'disposed';
  }

  function assertEnabled(entry: RegistryEntry): void {
    if (!entry.enabled) {
      throw new KnowledgeGraphConfigurationError(
        `Provider "${entry.name}" (${String(entry.kind)}) is disabled.`,
        { context: { kind: entry.kind, name: entry.name } },
      );
    }
  }

  function resolveName(kind: ProviderKind, name: string | undefined): string {
    if (name !== undefined) {
      return name;
    }
    const defaultName = defaultNames.get(kind);
    if (defaultName === undefined) {
      throw new KnowledgeGraphConfigurationError(
        `No default provider configured for kind "${String(kind)}".`,
        { context: { kind } },
      );
    }
    return defaultName;
  }

  function emitProviderInitialized(provider: Provider): void {
    events?.emit('provider:initialized', {
      provider,
      kind: provider.kind,
    });
  }

  function emitProviderError(provider: Provider, error: Error): void {
    const normalized =
      error instanceof KnowledgeGraphProviderError
        ? error
        : new KnowledgeGraphProviderError(error.message, {
            cause: error,
            context: { provider: provider.name, kind: provider.kind },
          });
    events?.emit('provider:error', { provider, error: normalized });
  }

  function assertFallbackChainCompatible(
    kind: ProviderKind,
    names: readonly string[],
    replacement?: RegistryEntry,
  ): void {
    if (names.length < 2 || kind !== 'embedding') {
      return;
    }

    const providers: Provider<'embedding'>[] = [];
    for (const name of names) {
      const entry =
        replacement?.name === name ? replacement : getEntry(kind, name);
      const provider = entry.provider;
      if (provider === undefined) {
        throw new KnowledgeGraphConfigurationError(
          `Cannot validate embedding fallback for lazy provider "${name}" before materialization.`,
          { context: { kind, name } },
        );
      }
      providers.push(provider as Provider<'embedding'>);
    }

    const baseline = requireEmbeddingVectorSpace(providers[0]!);
    for (let index = 1; index < providers.length; index++) {
      assertEmbeddingVectorSpacesCompatible(
        baseline,
        requireEmbeddingVectorSpace(providers[index]!),
      );
    }
  }

  async function initializePending(): Promise<void> {
    const pending = [...entries.values()].filter(
      (entry) =>
        entry.enabled &&
        (entry.state === 'registered' || entry.state === 'failed'),
    );
    if (pending.length === 0) {
      return;
    }

    const initializedInPass: RegistryEntry[] = [];

    try {
      for (const entry of pending) {
        entry.state = 'initializing';
        const provider = await materializeEntry(entry);

        if (provider.initialize !== undefined) {
          await provider.initialize(context);
        }

        entry.state = 'ready';
        initializedInPass.push(entry);
        emitProviderInitialized(provider);
      }
    } catch (error) {
      const failedEntry = pending.find(
        (entry) => entry.state === 'initializing',
      );
      if (failedEntry?.provider !== undefined) {
        emitProviderError(
          failedEntry.provider,
          toProviderError(error, failedEntry.provider),
        );
      }

      for (const entry of [...initializedInPass].reverse()) {
        const provider = entry.provider;
        if (provider?.dispose !== undefined) {
          try {
            await provider.dispose(context);
          } catch (disposeError) {
            if (provider !== undefined) {
              emitProviderError(
                provider,
                toProviderError(disposeError, provider),
              );
            }
          }
        }
        entry.state = 'failed';
      }

      for (const entry of pending) {
        if (entry.state === 'initializing') {
          entry.state = 'failed';
        }
      }

      if (error instanceof Error) {
        throw error;
      }
      throw new KnowledgeGraphProviderError('Provider initialization failed.', {
        cause: error,
      });
    }
  }

  const registry: ProviderRegistry = {
    register<K extends ProviderKind>(
      registration: ProviderRegistration<K>,
    ): void {
      const { kind, name } = registration;
      const key = registrationKey(kind, name);
      if (entries.has(key)) {
        throw new KnowledgeGraphConfigurationError(
          `Provider "${name}" is already registered for kind "${String(kind)}".`,
          { context: { kind, name } },
        );
      }

      storeEntry(createEntry(registration) as unknown as RegistryEntry);

      if (!defaultNames.has(kind)) {
        defaultNames.set(kind, name);
      }
    },

    get<K extends ProviderKind>(
      kind: K,
      name?: string | undefined,
    ): Provider<K> {
      const resolvedName = resolveName(kind, name);
      const entry = getEntry(kind, resolvedName) as RegistryEntry<K>;
      assertEnabled(entry);
      if (entry.provider === undefined) {
        throw new KnowledgeGraphConfigurationError(
          `Provider "${resolvedName}" (${String(kind)}) is not materialized yet; call initialize() first.`,
          { context: { kind, name: resolvedName } },
        );
      }
      if (entry.state !== 'ready' && entry.state !== 'registered') {
        throw new KnowledgeGraphConfigurationError(
          `Provider "${resolvedName}" (${String(kind)}) is not ready (state: ${entry.state}).`,
          { context: { kind, name: resolvedName, state: entry.state } },
        );
      }
      return entry.provider;
    },

    setDefault<K extends ProviderKind>(kind: K, name: string): void {
      getEntry(kind, name);
      defaultNames.set(kind, name);
    },

    getDefaultName<K extends ProviderKind>(kind: K): string | undefined {
      return defaultNames.get(kind);
    },

    enable(kind: ProviderKind, name: string): void {
      getEntry(kind, name).enabled = true;
    },

    disable(kind: ProviderKind, name: string): void {
      getEntry(kind, name).enabled = false;
    },

    replace<K extends ProviderKind>(
      kind: K,
      name: string,
      registration: ProviderRegistration<K>,
    ): void {
      if (registration.name !== name || registration.kind !== kind) {
        throw new KnowledgeGraphConfigurationError(
          'replace() registration must keep the same kind and name.',
          {
            context: {
              kind,
              name,
              registrationKind: registration.kind,
              registrationName: registration.name,
            },
          },
        );
      }
      const previous = entries.get(registrationKey(kind, name));
      if (previous === undefined) {
        registry.register(registration);
        return;
      }

      const next = createEntry(registration) as unknown as RegistryEntry;
      const chain = fallbackChains.get(kind);
      if (chain?.includes(name) === true) {
        // Validar antes de sustituir: un fallo deja el registro intacto.
        assertFallbackChainCompatible(kind, chain, next);
      }
      next.enabled = previous.enabled;
      // La misma clave conserva el orden, el predeterminado, el fallback y la composición.
      storeEntry(next);
      if (previous.provider !== next.provider) {
        retire(previous);
      }
    },

    unregister(kind: ProviderKind, name: string): void {
      const key = registrationKey(kind, name);
      const entry = entries.get(key);
      if (entry === undefined) {
        return;
      }
      entries.delete(key);
      if (defaultNames.get(kind) === name) {
        defaultNames.delete(kind);
        const next = [...entries.values()].find((item) => item.kind === kind);
        if (next !== undefined) {
          defaultNames.set(kind, next.name);
        }
      }
      const chain = fallbackChains.get(kind);
      if (chain !== undefined && chain.includes(name)) {
        fallbackChains.delete(kind);
      }
      const composition = compositions.get(kind);
      if (composition !== undefined && composition.names.includes(name)) {
        compositions.delete(kind);
      }
      retire(entry);
    },

    list(kind: ProviderKind): readonly string[] {
      return [...entries.values()]
        .filter((entry) => entry.kind === kind)
        .map((entry) => entry.name);
    },

    setFallbackChain(kind: ProviderKind, names: readonly string[]): void {
      if (names.length === 0) {
        fallbackChains.delete(kind);
        return;
      }
      for (const name of names) {
        getEntry(kind, name);
      }
      assertFallbackChainCompatible(kind, names);
      fallbackChains.set(kind, [...names]);
    },

    getFallbackChain(kind: ProviderKind): readonly string[] {
      return fallbackChains.get(kind) ?? [];
    },

    async runWithFallback<K extends ProviderKind, T>(
      kind: K,
      run: (provider: Provider<K>) => Promise<T> | T,
      options?: { readonly names?: readonly string[] | undefined } | undefined,
    ): Promise<T> {
      const chain = options?.names ??
        fallbackChains.get(kind) ?? [resolveName(kind, undefined)];
      if (chain.length === 0) {
        throw new KnowledgeGraphConfigurationError(
          `No providers configured for fallback on kind "${String(kind)}".`,
          { context: { kind } },
        );
      }

      const candidates = chain
        .map((name) => getEntry(kind, name) as unknown as RegistryEntry<K>)
        .filter((entry) => entry.enabled);
      if (candidates.length === 0) {
        throw new KnowledgeGraphConfigurationError(
          `Every provider in the fallback chain for kind "${String(kind)}" is disabled.`,
          { context: { kind, names: [...chain] } },
        );
      }
      if (kind === 'embedding' && candidates.length > 1) {
        for (const entry of candidates) {
          await materializeEntry(entry);
        }
        assertFallbackChainCompatible(
          kind,
          candidates.map((entry) => entry.name),
        );
      }

      const errors: Error[] = [];
      for (let index = 0; index < candidates.length; index++) {
        const entry = candidates[index]!;
        const provider = await materializeEntry(entry);
        try {
          await ensureUsable(entry);
          return await run(provider);
        } catch (error) {
          const normalized = toProviderError(error, provider);
          emitProviderError(provider, normalized);
          errors.push(normalized);
          const hasNext = index < candidates.length - 1;
          if (!hasNext || !isFallbackEligible(normalized)) {
            throw normalized;
          }
        }
      }

      throw (
        errors.at(-1) ??
        new KnowledgeGraphProviderError('Fallback chain failed.')
      );
    },

    setComposition<K extends ProviderKind>(
      kind: K,
      config: ProviderCompositionConfig,
    ): void {
      for (const name of config.names) {
        getEntry(kind, name);
      }
      compositions.set(kind, config);
    },

    async runComposed<K extends ProviderKind, T>(
      kind: K,
      run: (provider: Provider<K>) => Promise<T> | T,
      merge: (results: readonly T[]) => T,
    ): Promise<T> {
      const config = compositions.get(kind);
      if (config === undefined || config.names.length === 0) {
        throw new KnowledgeGraphConfigurationError(
          `No composition configured for kind "${String(kind)}".`,
          { context: { kind } },
        );
      }

      const strategy = config.strategy ?? 'parallel';
      switch (strategy) {
        case 'parallel': {
          const results = await Promise.all(
            config.names.map(async (name) => {
              const entry = getEntry(kind, name) as RegistryEntry<K>;
              assertEnabled(entry);
              return run(await ensureUsable(entry));
            }),
          );
          return merge(results);
        }
        default: {
          const _exhaustive: never = strategy;
          return _exhaustive;
        }
      }
    },

    initialize(): Promise<void> {
      // Las llamadas simultáneas comparten la misma inicialización.
      initializing ??= initializePending().finally(() => {
        initializing = undefined;
      });
      return initializing;
    },

    async disposeRetired(): Promise<void> {
      const errors: Error[] = [];
      await disposeAllRetired(errors);
      throwDisposeErrors(errors);
    },

    async dispose(): Promise<void> {
      const ready = [...entries.values()]
        .filter((entry) => entry.state === 'ready')
        .reverse();
      const errors: Error[] = [];
      await disposeAllRetired(errors);
      for (const entry of ready) {
        if (entry.provider !== undefined) {
          await disposeProvider(entry.provider, errors);
        }
        entry.state = 'disposed';
      }
      throwDisposeErrors(errors);
    },

    async healthCheck(): Promise<ProviderRegistryHealthReport> {
      const results: ProviderRegistryHealthEntry[] = [];
      for (const entry of entries.values()) {
        if (!entry.enabled || entry.state !== 'ready') {
          continue;
        }
        const provider = entry.provider;
        if (provider === undefined) {
          continue;
        }
        let result: ProviderHealthCheckResult = { ok: true };
        if (provider.healthCheck !== undefined) {
          try {
            result = await provider.healthCheck(context);
          } catch (error) {
            result = {
              ok: false,
              message: toProviderError(error, provider).message,
            };
          }
        }
        results.push({
          kind: entry.kind,
          name: entry.name,
          state: entry.state,
          result,
        });
      }
      return {
        ok: results.every((item) => item.result.ok),
        entries: results,
      };
    },

    resolve<K extends ProviderKind>(
      kind: K,
      name?: string | undefined,
    ): Provider<K> {
      return registry.get(kind, name);
    },
  };

  return registry;
}
