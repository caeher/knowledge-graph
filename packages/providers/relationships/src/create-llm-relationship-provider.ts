import {
  assertNotCancelled,
  type DelimitedDocumentPromptTemplate,
  type ExtractRelationshipsInput,
  type ExtractRelationshipsOptions,
  type ExtractRelationshipsResult,
  type LlmInvocationBudgetTracker,
  type LlmProvider,
  type ProcessingContext,
  type RelationshipProvider,
} from '@caeher/knowledge-graph-contracts';
import type { ProviderExecutor } from '@caeher/knowledge-graph';

import { extractLlmRelationships } from './extract-llm-relationships.js';

export interface LlmRelationshipProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly llm: LlmProvider;
  readonly executor?: ProviderExecutor | undefined;
  readonly promptTemplate?: DelimitedDocumentPromptTemplate | undefined;
  readonly budget?: LlmInvocationBudgetTracker | undefined;
  readonly allowedTypes?: readonly string[] | undefined;
  readonly openTypes?: boolean | undefined;
  readonly confidence?: number | undefined;
}

export function createLlmRelationshipProvider(
  options: LlmRelationshipProviderOptions,
): RelationshipProvider {
  const name = options.name ?? 'llm-relationships';
  const version = options.version ?? '1.0.0';

  return {
    name,
    version,
    kind: 'relationship',
    execution: 'remote',
    capabilities: ['llm'],
    configFingerprint: JSON.stringify([
      options.llm.name,
      options.llm.version,
      options.llm.defaultModel,
      options.promptTemplate ?? null,
      options.allowedTypes ?? null,
      options.openTypes ?? false,
      options.confidence ?? null,
    ]),

    async extract(
      input: ExtractRelationshipsInput,
      ctx: ProcessingContext,
      callOptions?: ExtractRelationshipsOptions | undefined,
    ): Promise<ExtractRelationshipsResult> {
      assertNotCancelled(ctx);
      return extractLlmRelationships({
        input,
        llm: options.llm,
        ctx,
        providerName: name,
        allowedTypes: callOptions?.allowedTypes ?? options.allowedTypes,
        ...(options.executor !== undefined
          ? { executor: options.executor }
          : {}),
        ...(options.promptTemplate !== undefined
          ? { promptTemplate: options.promptTemplate }
          : {}),
        ...(options.budget !== undefined ? { budget: options.budget } : {}),
        ...(options.openTypes !== undefined
          ? { openTypes: options.openTypes }
          : {}),
        ...(options.confidence !== undefined
          ? { confidence: options.confidence }
          : {}),
      });
    },
  };
}
