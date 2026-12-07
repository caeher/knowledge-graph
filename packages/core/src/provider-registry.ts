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
} from '@knowledge-graph/contracts';
import type { EventBus } from '@knowledge-graph/event-system';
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

function assertProviderMatchesRegistration<K extends ProviderKind>(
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
    assertProviderMatchesRegistration(entry.kind, entry.name, created);
    entry.provider = created;
    if (!entry.registrationEmitted) {
      events?.emit('provider:registered', { provider: created });
      entry.registrationEmitted = true;
    }
    return created;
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
  ): void {
    if (names.length < 2 || kind !== 'embedding') {
      return;
    }

    const providers: Provider<'embedding'>[] = [];
    for (const name of names) {
      const entry = getEntry(kind, name);
      assertEnabled(entry);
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
        entry.registrationEmitted = true;
        events?.emit('provider:registered', {
          provider: registration.provider,
        });
      }

      entries.set(key, entry as RegistryEntry);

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
      registry.unregister(kind, name);
      registry.register(registration);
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
      entry.state = 'disposed';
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

      const errors: Error[] = [];
      for (let index = 0; index < chain.length; index++) {
        const name = chain[index]!;
        const entry = getEntry(kind, name) as RegistryEntry<K>;
        assertEnabled(entry);
        const provider = await materializeEntry(entry);
        try {
          return await run(provider);
        } catch (error) {
          const normalized = toProviderError(error, provider);
          emitProviderError(provider, normalized);
          errors.push(normalized);
          const hasNext = index < chain.length - 1;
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
              const provider = await materializeEntry(entry);
              return run(provider);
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

    async initialize(): Promise<void> {
      const pending = [...entries.values()].filter(
        (entry) => entry.enabled && entry.state === 'registered',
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
        throw new KnowledgeGraphProviderError(
          'Provider initialization failed.',
          {
            cause: error,
          },
        );
      }
    },

    async dispose(): Promise<void> {
      const ready = [...entries.values()]
        .filter((entry) => entry.state === 'ready')
        .reverse();
      for (const entry of ready) {
        const provider = entry.provider;
        if (provider?.dispose !== undefined) {
          await provider.dispose(context);
        }
        entry.state = 'disposed';
      }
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
          result = await provider.healthCheck(context);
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
