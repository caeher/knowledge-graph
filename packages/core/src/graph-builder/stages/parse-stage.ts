import {
  selectDocumentParser,
  type DocumentParserProvider,
  type ParseDocumentInput,
  type ParseDocumentResult,
} from '@caeher/knowledge-graph-contracts';
import { defineStage } from '@caeher/knowledge-graph-pipeline';
import type {
  StageDefinition,
  StageInputBag,
} from '@caeher/knowledge-graph-pipeline';

import { parseDocumentFallback } from '../fallback-parse.js';
import { providerCacheIdentity } from '../provider-cache-identity.js';

export interface GraphBuildParseStageInput extends StageInputBag {
  readonly source?: string | undefined;
  readonly mimeType?: string | undefined;
  readonly fileExtension?: string | undefined;
  readonly title?: string | undefined;
  readonly origin?: ParseDocumentInput['origin'];
  readonly encoding?: string | undefined;
}

export function createGraphBuildParseStage(
  parsers: readonly DocumentParserProvider[],
): StageDefinition<GraphBuildParseStageInput, ParseDocumentResult> {
  return defineStage({
    id: 'parse',
    version: '1',
    scope: 'document',
    cacheConfig: {
      parsers: parsers.map(providerCacheIdentity),
    },
    run: async (ctx, input) => {
      const source = typeof input.source === 'string' ? input.source : '';
      const parseInput: ParseDocumentInput = {
        content: source,
        ...(input.mimeType !== undefined ? { mimeType: input.mimeType } : {}),
        ...(input.fileExtension !== undefined
          ? { fileExtension: input.fileExtension }
          : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.origin !== undefined ? { origin: input.origin } : {}),
        ...(input.encoding !== undefined ? { encoding: input.encoding } : {}),
      };
      const parser = selectDocumentParser(parsers, parseInput);
      if (parser === undefined) {
        return {
          document: parseDocumentFallback(source, input.mimeType, input.title),
          warnings: [],
        };
      }
      return parser.parse(parseInput, ctx);
    },
  });
}
