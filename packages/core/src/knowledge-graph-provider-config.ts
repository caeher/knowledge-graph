import {
  KnowledgeGraphConfigurationError,
  type Provider,
  type ProviderKind,
} from '@caeher/knowledge-graph-contracts';

import { registerBuiltinSerializationProvider } from './builtin-json-serialization.js';
import { registerBuiltinMemoryProvider } from './builtin-memory-providers.js';
import type {
  KnowledgeGraphProviderCategoryInput,
  KnowledgeGraphProvidersConfig,
} from './knowledge-graph-types.js';
import type {
  ProviderFactory,
  ProviderRegistration,
  ProviderRegistry,
} from './provider-registry-types.js';

const DEFAULT_MEMORY_KINDS = [
  'graph-storage',
  'vector-storage',
  'cache',
  'serialization',
] as const satisfies readonly ProviderKind[];

const CATEGORY_ALIAS_TO_KIND = {
  storage: 'graph-storage',
  vectors: 'vector-storage',
} as const;

function isProviderFactory<K extends ProviderKind>(
  value: KnowledgeGraphProviderCategoryInput<K>,
): value is ProviderFactory<K> {
  return typeof value === 'function';
}

function normalizeCategoryKind(key: string): ProviderKind {
  if (key === 'storage') {
    return CATEGORY_ALIAS_TO_KIND.storage;
  }
  if (key === 'vectors') {
    return CATEGORY_ALIAS_TO_KIND.vectors;
  }
  return key as ProviderKind;
}

function assertProviderKind<K extends ProviderKind>(
  expected: K,
  provider: Provider<K>,
  path: string,
): void {
  if (provider.kind !== expected) {
    throw new KnowledgeGraphConfigurationError(
      `Provider "${provider.name}" at ${path} declares kind "${String(provider.kind)}" but category "${String(expected)}" was expected.`,
      {
        context: {
          path,
          expectedKind: expected,
          actualKind: provider.kind,
          name: provider.name,
        },
      },
    );
  }
}

function registerSingle<K extends ProviderKind>(
  registry: ProviderRegistry,
  kind: K,
  input: Exclude<KnowledgeGraphProviderCategoryInput<K>, readonly unknown[]>,
  path: string,
): void {
  if (isProviderFactory(input)) {
    registry.register({
      kind,
      name: 'default',
      factory: input,
    });
    return;
  }
  assertProviderKind(kind, input, path);
  registry.register({
    kind,
    name: input.name,
    provider: input,
  });
}

function registerList<K extends ProviderKind>(
  registry: ProviderRegistry,
  kind: K,
  list: readonly ProviderRegistration<K>[],
  path: string,
): void {
  if (list.length === 0) {
    throw new KnowledgeGraphConfigurationError(
      `Provider list for category "${String(kind)}" cannot be empty.`,
      { context: { kind, path } },
    );
  }
  const seen = new Set<string>();
  for (const [index, registration] of list.entries()) {
    const entryPath = `${path}[${String(index)}]`;
    if (registration.kind !== kind) {
      throw new KnowledgeGraphConfigurationError(
        `Registration at ${entryPath} declares kind "${String(registration.kind)}" but category "${String(kind)}" was expected.`,
        {
          context: {
            path: entryPath,
            expectedKind: kind,
            actualKind: registration.kind,
          },
        },
      );
    }
    if (seen.has(registration.name)) {
      throw new KnowledgeGraphConfigurationError(
        `Duplicate provider name "${registration.name}" for category "${String(kind)}".`,
        { context: { kind, name: registration.name, path: entryPath } },
      );
    }
    seen.add(registration.name);
    registry.register(registration);
  }
}

function registerCategory<K extends ProviderKind>(
  registry: ProviderRegistry,
  kind: K,
  input: KnowledgeGraphProviderCategoryInput<K>,
  path: string,
): void {
  if (Array.isArray(input)) {
    registerList(registry, kind, input, path);
    return;
  }
  registerSingle(
    registry,
    kind,
    input as Exclude<
      KnowledgeGraphProviderCategoryInput<K>,
      readonly unknown[]
    >,
    path,
  );
}

function configDeclaresKind(
  config: KnowledgeGraphProvidersConfig | undefined,
  kind: ProviderKind,
): boolean {
  if (config === undefined) {
    return false;
  }
  if (config[kind] !== undefined) {
    return true;
  }
  if (kind === 'graph-storage' && config.storage !== undefined) {
    return true;
  }
  if (kind === 'vector-storage' && config.vectors !== undefined) {
    return true;
  }
  return false;
}

export function registerKnowledgeGraphProviders(
  registry: ProviderRegistry,
  config: KnowledgeGraphProvidersConfig | undefined,
): void {
  for (const kind of DEFAULT_MEMORY_KINDS) {
    if (!configDeclaresKind(config, kind)) {
      if (kind === 'serialization') {
        registerBuiltinSerializationProvider(registry);
      } else {
        registerBuiltinMemoryProvider(registry, kind);
      }
    }
  }

  if (config === undefined) {
    return;
  }

  for (const [key, value] of Object.entries(config)) {
    if (value === undefined) {
      continue;
    }
    const kind = normalizeCategoryKind(key);
    const path = `providers.${key}`;
    registerCategory(
      registry,
      kind,
      value as KnowledgeGraphProviderCategoryInput,
      path,
    );
  }
}
