import {
  KnowledgeGraphConfigurationError,
  type ChunkingProvider,
  type DocumentChunk,
  type ParsedDocument,
} from '@caeher/knowledge-graph-contracts';
import {
  defineStage,
  flattenStageInput,
} from '@caeher/knowledge-graph-pipeline';
import type {
  StageDefinition,
  StageInputBag,
} from '@caeher/knowledge-graph-pipeline';

import { providerCacheIdentity } from '../provider-cache-identity.js';
import { chunkDocumentFallback } from '../fallback-chunk.js';
import { parseDocumentFallback } from '../fallback-parse.js';

export interface GraphBuildChunkStageInput extends StageInputBag {
  readonly documentId?: string | undefined;
  readonly source?: string | undefined;
  readonly mimeType?: string | undefined;
  readonly title?: string | undefined;
  readonly parse?:
    { readonly document?: ParsedDocument | undefined } | undefined;
  readonly document?: ParsedDocument | undefined;
}

export interface GraphBuildChunkStageOutput extends StageInputBag {
  readonly chunking: { readonly chunks: readonly DocumentChunk[] };
}

export function createGraphBuildChunkStage(
  chunking: ChunkingProvider | undefined,
  dependsOn: readonly string[],
): StageDefinition<GraphBuildChunkStageInput, GraphBuildChunkStageOutput> {
  return defineStage({
    id: 'chunk',
    version: '1',
    scope: 'document',
    ...(dependsOn.length === 0 ? {} : { dependsOn }),
    cacheConfig: {
      provider: chunking === undefined ? null : providerCacheIdentity(chunking),
    },
    run: async (ctx, bag, item) => {
      const input = flattenStageInput(bag, 'parse');
      const documentId = input.documentId ?? item?.documentId;
      const source = typeof input.source === 'string' ? input.source : '';
      if (documentId === undefined) {
        throw new KnowledgeGraphConfigurationError(
          'Chunk stage requires a document id.',
        );
      }
      const parsed =
        input.parse?.document ??
        input.document ??
        parseDocumentFallback(source, input.mimeType, input.title);
      if (chunking !== undefined) {
        const result = await chunking.chunk(
          { documentId, source, parsed },
          ctx,
        );
        return { chunking: { chunks: result.chunks } };
      }
      const fallback = await chunkDocumentFallback(
        documentId,
        parsed.text ?? source,
      );
      return { chunking: { chunks: [fallback] } };
    },
  });
}
