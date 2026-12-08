import type { Provider, ProviderKind } from '@caeher/knowledge-graph-contracts';

import type { ProviderRegistry } from './provider-registry-types.js';

/** Provider activo de una categoría, o `undefined` si no se registró ninguno. */
export function optionalProvider<P extends Provider>(
  registry: ProviderRegistry,
  kind: ProviderKind,
): P | undefined {
  return registry.list(kind).length === 0
    ? undefined
    : (registry.get(kind) as unknown as P);
}
