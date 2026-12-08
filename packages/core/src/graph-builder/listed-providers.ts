import {
  KnowledgeGraphConfigurationError,
  type ChunkingProvider,
  type DocumentParserProvider,
  type EntityProvider,
  type KeywordProvider,
  type Provider,
  type ProviderKind,
  type RelationshipProvider,
} from '@caeher/knowledge-graph-contracts';

import type { ProviderRegistry } from '../provider-registry-types.js';

export function listProvidersOfKind<K extends ProviderKind>(
  registry: ProviderRegistry,
  kind: K,
): readonly Provider<K>[] {
  return registry.list(kind).map((name) => registry.get(kind, name));
}

function hasMethod(provider: object, method: string): boolean {
  return (
    method in provider &&
    typeof (provider as Record<string, unknown>)[method] === 'function'
  );
}

export function asParserProviders(
  providers: readonly Provider<'parser'>[],
): readonly DocumentParserProvider[] {
  return providers.filter((provider): provider is DocumentParserProvider =>
    hasMethod(provider, 'parse'),
  );
}

export function asChunkingProvider(
  provider: Provider<'chunking'>,
): ChunkingProvider {
  if (!hasMethod(provider, 'chunk')) {
    throw new KnowledgeGraphConfigurationError(
      `Chunking provider "${provider.name}" does not implement chunk().`,
    );
  }
  return provider as ChunkingProvider;
}

export function asKeywordProvider(
  provider: Provider<'keyword'>,
): KeywordProvider {
  if (!hasMethod(provider, 'extract')) {
    throw new KnowledgeGraphConfigurationError(
      `Keyword provider "${provider.name}" does not implement extract().`,
    );
  }
  return provider as KeywordProvider;
}

export function asEntityProviders(
  providers: readonly Provider<'entity'>[],
): readonly EntityProvider[] {
  return providers.filter((provider): provider is EntityProvider =>
    hasMethod(provider, 'extract'),
  );
}

export function asRelationshipProviders(
  providers: readonly Provider<'relationship'>[],
): readonly RelationshipProvider[] {
  return providers.filter((provider): provider is RelationshipProvider =>
    hasMethod(provider, 'extract'),
  );
}
