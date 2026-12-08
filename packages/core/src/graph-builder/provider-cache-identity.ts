import type { JsonValue, Provider } from '@caeher/knowledge-graph-contracts';

/** Lo que distingue los resultados de un provider dentro de una clave de caché. */
export function providerCacheIdentity(provider: Provider): JsonValue {
  const { defaultModel } = provider as { readonly defaultModel?: unknown };
  return {
    name: provider.name,
    version: provider.version,
    ...(typeof defaultModel === 'string' ? { defaultModel } : {}),
    ...(provider.configFingerprint === undefined
      ? {}
      : { configFingerprint: provider.configFingerprint }),
  };
}
