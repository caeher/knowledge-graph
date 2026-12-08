import type {
  CacheProvider,
  JsonValue,
  ProcessingContext,
  Provider,
} from '@caeher/knowledge-graph-contracts';
import {
  serializeCanonicalJson,
  sha256Hex,
} from '@caeher/knowledge-graph-graph-model';
import {
  PIPELINE_STAGE_CACHE_NAMESPACE,
  pipelineDocumentCacheTag,
} from '@caeher/knowledge-graph-pipeline';

import { providerCacheIdentity } from './provider-cache-identity.js';

export interface ChunkExtractionCache {
  readonly provider: CacheProvider;
  /** Con `true` se recalcula, pero el resultado sustituye al guardado. */
  readonly bypassRead: boolean;
}

/**
 * Reutiliza la extracción remota de un chunk cuyo texto no cambió aunque sí lo
 * haya hecho el resto del documento. Los providers locales se ejecutan siempre:
 * recalcular cuesta menos que consultar la caché.
 */
export async function extractChunkWithCache<T>(
  cache: ChunkExtractionCache | undefined,
  provider: Provider,
  documentId: string,
  input: JsonValue,
  ctx: ProcessingContext,
  compute: () => Promise<T>,
): Promise<T> {
  if (cache === undefined || provider.execution !== 'remote') {
    return compute();
  }
  const key = `chunk-extraction:${await sha256Hex(
    serializeCanonicalJson({
      kind: provider.kind,
      provider: providerCacheIdentity(provider),
      documentId,
      input,
    }),
  )}`;
  const options = { namespace: PIPELINE_STAGE_CACHE_NAMESPACE };
  if (!cache.bypassRead) {
    const cached = await cache.provider.get(key, options, ctx);
    if (cached !== undefined && cached !== null) {
      return cached as T;
    }
  }
  const result = await compute();
  await cache.provider.set(
    key,
    JSON.parse(JSON.stringify(result)) as JsonValue,
    { ...options, tags: [pipelineDocumentCacheTag(documentId)] },
    ctx,
  );
  return result;
}
