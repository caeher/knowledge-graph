import { stringifyForJson } from '../serialize.js';
import { sha256Hex } from '../llm/digest.js';
import type { EmbeddingTextKind } from './embedding-types.js';

export interface BuildEmbeddingResultCacheKeyInput {
  readonly providerName: string;
  readonly providerVersion: string;
  readonly model: string;
  readonly textKind: EmbeddingTextKind;
  readonly textContentHash: string;
}

/**
 * Clave estable para reutilizar un vector cuando el contenido y el espacio no cambian.
 */
export async function buildEmbeddingResultCacheKey(
  input: BuildEmbeddingResultCacheKeyInput,
): Promise<string> {
  const payload = {
    providerName: input.providerName,
    providerVersion: input.providerVersion,
    model: input.model,
    textKind: input.textKind,
    textContentHash: input.textContentHash,
  };
  return sha256Hex(stringifyForJson(payload));
}

export async function hashEmbeddingTextForCache(text: string): Promise<string> {
  return sha256Hex(text);
}
