import { KnowledgeGraphUnsupportedCapabilityError } from '../errors.js';
import { assertCapability } from '../provider-capabilities.js';
import type { GraphStorageProvider } from './graph-storage-provider.js';

export function assertGraphStorageTransactionCapability(
  provider: GraphStorageProvider,
): void {
  assertCapability(provider, 'transactions');
}

export function assertGraphStorageFullTextCapability(
  provider: GraphStorageProvider,
): void {
  assertCapability(provider, 'full-text-search');
}

export function assertGraphStorageNativeTraversalCapability(
  provider: GraphStorageProvider,
): void {
  assertCapability(provider, 'native-traversal');
}

export function throwGraphStorageUnsupportedCapability(
  provider: GraphStorageProvider,
  capability: string,
): never {
  throw new KnowledgeGraphUnsupportedCapabilityError(
    `Provider "${provider.name}" (graph-storage) does not support capability "${capability}".`,
    {
      context: {
        provider: provider.name,
        kind: provider.kind,
        capability,
      },
    },
  );
}
