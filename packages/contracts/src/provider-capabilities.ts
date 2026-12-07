import { KnowledgeGraphUnsupportedCapabilityError } from './errors.js';
import type { CapabilityForKind, ProviderKind } from './provider-kinds.js';
import type { Provider } from './provider.js';

export function supports<
  K extends ProviderKind,
  C extends CapabilityForKind<K>,
>(provider: Provider<K>, capability: C): boolean {
  return provider.capabilities.includes(capability);
}

export function assertCapability<
  K extends ProviderKind,
  C extends CapabilityForKind<K>,
>(provider: Provider<K>, capability: C): void {
  if (supports(provider, capability)) {
    return;
  }

  throw new KnowledgeGraphUnsupportedCapabilityError(
    `Provider "${provider.name}" (${String(provider.kind)}) does not support capability "${String(capability)}".`,
    {
      context: {
        provider: provider.name,
        kind: provider.kind,
        capability,
      },
    },
  );
}
