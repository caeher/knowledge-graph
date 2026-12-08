import {
  KnowledgeGraphConfigurationError,
  type ExtractKeywordsResult,
  type KeywordProvider,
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

export interface GraphBuildKeywordStageInput extends StageInputBag {
  readonly documentId?: string | undefined;
  readonly source?: string | undefined;
}

export interface GraphBuildKeywordStageOutput extends StageInputBag {
  readonly keywords: ExtractKeywordsResult;
}

export function createGraphBuildKeywordStage(
  provider: KeywordProvider,
  dependsOn: readonly string[],
  minScore: number,
): StageDefinition<GraphBuildKeywordStageInput, GraphBuildKeywordStageOutput> {
  return defineStage({
    id: 'keywords',
    version: '1',
    scope: 'document',
    ...(dependsOn.length === 0 ? {} : { dependsOn }),
    cacheConfig: {
      provider: providerCacheIdentity(provider),
      minScore,
    },
    run: async (ctx, bag, item) => {
      const input = flattenStageInput(bag, 'parse');
      const documentId = input.documentId ?? item?.documentId;
      const source = typeof input.source === 'string' ? input.source : '';
      if (documentId === undefined) {
        throw new KnowledgeGraphConfigurationError(
          'Keyword stage requires a document id.',
        );
      }
      const keywords = await provider.extract({ documentId, source }, ctx, {
        minScore,
      });
      return { keywords };
    },
  });
}
