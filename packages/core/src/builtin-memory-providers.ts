import {
  createInMemoryCache,
  createInMemoryGraphStorage,
  createInMemoryVectorStorage,
} from '@caeher/knowledge-graph-memory-engine';

import type { ProviderRegistry } from './provider-registry-types.js';

export type BuiltinMemoryProviderKind =
  'graph-storage' | 'vector-storage' | 'cache';

/** Registra el motor en memoria para las categorías que el usuario no configura. */
export function registerBuiltinMemoryProvider(
  registry: ProviderRegistry,
  kind: BuiltinMemoryProviderKind,
): void {
  switch (kind) {
    case 'graph-storage': {
      const provider = createInMemoryGraphStorage({ name: 'memory' });
      registry.register({ kind, name: provider.name, provider });
      return;
    }
    case 'vector-storage': {
      const provider = createInMemoryVectorStorage({ name: 'memory' });
      registry.register({ kind, name: provider.name, provider });
      return;
    }
    case 'cache': {
      const provider = createInMemoryCache({ name: 'memory' });
      registry.register({ kind, name: provider.name, provider });
      return;
    }
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}
