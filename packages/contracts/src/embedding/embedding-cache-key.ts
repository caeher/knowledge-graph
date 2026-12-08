import { serializeCanonicalJson } from '@caeher/knowledge-graph-graph-model';

import { sha256Hex } from '../llm/digest.js';
import type { EmbeddingTextKind } from './embedding-types.js';

export interface BuildEmbeddingResultCacheKeyInput {
  readonly providerName: string;
  readonly providerVersion: string;
  readonly model: string;
  /** Un mismo modelo puede producir espacios distintos según su configuración. */
  readonly dimensions?: number | undefined;
  readonly normalization?: string | undefined;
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
    dimensions: input.dimensions ?? null,
    normalization: input.normalization ?? null,
    textKind: input.textKind,
    textContentHash: input.textContentHash,
  };
  return sha256Hex(serializeCanonicalJson(payload));
}

export async function hashEmbeddingTextForCache(text: string): Promise<string> {
  return sha256Hex(text);
}
