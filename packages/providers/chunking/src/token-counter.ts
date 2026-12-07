/** Cuenta tokens de un fragmento para políticas de tamaño de chunk. */
export interface TokenCounter {
  /**
   * Identifica el algoritmo y su versión en la clave de caché. Sin él, los chunks no se
   * guardan en la caché de etapa.
   */
  readonly id?: string | undefined;
  count(text: string): number;
}

/**
 * Aproximación por defecto: ~1 token por cada 4 caracteres UTF-16,
 * redondeando hacia arriba y con mínimo 1 para texto no vacío.
 */
export function createApproximateTokenCounter(charsPerToken = 4): TokenCounter {
  const ratio = Math.max(1, charsPerToken);
  return {
    id: `approximate:${String(ratio)}`,
    count(text: string): number {
      if (text.length === 0) {
        return 0;
      }
      return Math.max(1, Math.ceil(text.length / ratio));
    },
  };
}

export const DEFAULT_MAX_CHUNK_TOKENS = 512;
export const DEFAULT_OVERLAP_TOKENS = 64;
