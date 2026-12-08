import {
  assertNotCancelled,
  type DelimitedDocumentPromptTemplate,
  type EntityProvider,
  type ExtractEntitiesInput,
  type ExtractEntitiesOptions,
  type ExtractEntitiesResult,
  type LlmInvocationBudgetTracker,
  type LlmProvider,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import type { ProviderExecutor } from '@caeher/knowledge-graph';

import { extractLlmEntities } from './extract-llm-entities.js';

export interface LlmEntityProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly llm: LlmProvider;
  readonly executor?: ProviderExecutor | undefined;
  readonly promptTemplate?: DelimitedDocumentPromptTemplate | undefined;
  readonly budget?: LlmInvocationBudgetTracker | undefined;
  readonly confidence?: number | undefined;
}

export function createLlmEntityProvider(
  options: LlmEntityProviderOptions,
): EntityProvider {
  const name = options.name ?? 'llm-entities';
  const version = options.version ?? '1.0.0';

  return {
    name,
    version,
    kind: 'entity',
    execution: 'remote',
    capabilities: ['llm'],

    async extract(
      input: ExtractEntitiesInput,
      ctx: ProcessingContext,
      callOptions?: ExtractEntitiesOptions | undefined,
    ): Promise<ExtractEntitiesResult> {
      assertNotCancelled(ctx);
      const schema = callOptions?.schema;
      return extractLlmEntities({
        input,
        llm: options.llm,
        ctx,
        providerName: name,
        ...(options.executor !== undefined
          ? { executor: options.executor }
          : {}),
        ...(options.promptTemplate !== undefined
          ? { promptTemplate: options.promptTemplate }
          : {}),
        ...(options.budget !== undefined ? { budget: options.budget } : {}),
        ...(options.confidence !== undefined
          ? { confidence: options.confidence }
          : {}),
        ...(schema !== undefined ? { schema } : {}),
      }).then((mentions) => ({
        documentId: input.documentId,
        chunkId: input.chunkId,
        mentions,
      }));
    },
  };
}
