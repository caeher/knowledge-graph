import type { EmbeddingVectorSpace } from './embedding-vector-space.js';
import type { CapabilityForKind, ProviderKind } from './provider-kinds.js';
import type { VectorStorageLimits } from './vector-storage/vector-storage-types.js';
import type {
  ProviderDisposeFn,
  ProviderHealthCheckFn,
  ProviderInitializeFn,
} from './provider-lifecycle.js';
import type { ProviderExecution } from './provider-lifecycle.js';

export interface Provider<K extends ProviderKind = ProviderKind> {
  readonly name: string;
  readonly version: string;
  readonly kind: K;
  readonly capabilities: readonly CapabilityForKind<K>[];
  readonly execution: ProviderExecution;
  /**
   * Espacio vectorial declarado; obligatorio para providers `embedding` usados en fallback.
   */
  readonly embeddingVectorSpace?: EmbeddingVectorSpace | undefined;
  /**
   * Límites declarados para providers `vector-storage` (métricas, filtros, dimensión máxima).
   */
  readonly vectorStorageLimits?: VectorStorageLimits | undefined;
  /**
   * Huella de las opciones que cambian los resultados (tamaños, reglas, prompt…).
   * Forma parte de la clave de caché: sin ella, cambiarlas exige subir `version`.
   */
  readonly configFingerprint?: string | undefined;
  readonly initialize?: ProviderInitializeFn | undefined;
  readonly healthCheck?: ProviderHealthCheckFn | undefined;
  readonly dispose?: ProviderDisposeFn | undefined;
}
