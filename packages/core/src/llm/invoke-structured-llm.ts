import {
  assertCapability,
  buildInstructionModeStructuredPreamble,
  EMPTY_LLM_TOKEN_USAGE,
  findQuotesMissingFromSource,
  KnowledgeGraphCancelledError,
  mergeLlmTokenUsage,
  parseJsonFromModelText,
  supports,
  validateStructuredModelValue,
  type LlmFinishReason,
  type LlmGenerateOptions,
  type LlmInvocationBudgetTracker,
  type LlmMessage,
  type LlmProvider,
  type LlmStructuredOutputConfig,
  type LlmTokenUsage,
  type ProcessingContext,
  type StandardSchema,
  type ValidationIssue,
  type VerifiableQuote,
} from '@caeher/knowledge-graph-contracts';

import type { ProviderExecutor } from '../provider-executor-types.js';
import type {
  EvidenceQuoteExtractor,
  StructuredLlmInvocationReport,
  StructuredLlmInvocationResult,
  StructuredLlmOutcome,
} from './structured-llm-types.js';

const DEFAULT_STRUCTURED_REPAIR_ATTEMPTS = 1;

export interface InvokeStructuredLlmInput {
  readonly messages: readonly LlmMessage[];
  readonly model?: string | undefined;
  readonly structuredOutput: LlmStructuredOutputConfig;
}

export interface InvokeStructuredLlmOptions<Input, Output> {
  readonly schema: StandardSchema<Input, Output>;
  readonly generateOptions?: LlmGenerateOptions | undefined;
  readonly repairMaxAttempts?: number | undefined;
  readonly budget?: LlmInvocationBudgetTracker | undefined;
  readonly sourceTextForEvidence?: string | undefined;
  readonly extractEvidenceQuotes?: EvidenceQuoteExtractor<Output> | undefined;
  readonly executorOptions?: Parameters<ProviderExecutor['execute']>[2];
}

function formatRepairMessages(
  baseMessages: readonly LlmMessage[],
  previousAnswer: string,
  issues: readonly ValidationIssue[],
): LlmMessage[] {
  const summary = issues
    .map((issue) => `${issue.path}: ${issue.reason}`)
    .join('\n');
  return [
    ...baseMessages,
    {
      role: 'assistant',
      // Los modelos rechazan mensajes vacíos.
      content: previousAnswer.trim() === '' ? '(empty)' : previousAnswer,
    },
    {
      role: 'user',
      content: `Your previous answer is not valid:\n${summary}\n\nReturn the complete corrected JSON.`,
    },
  ];
}

/** El presupuesto se agotó al reintentar; no es un fallo del proveedor. */
class BudgetExhaustedError extends KnowledgeGraphCancelledError {}

interface StructuredRawResponse {
  readonly rawText: string;
  readonly usage: LlmTokenUsage;
  readonly finishReason: LlmFinishReason;
}

async function callLlmForStructuredRaw<Input, Output>(
  provider: LlmProvider,
  executor: ProviderExecutor,
  input: InvokeStructuredLlmInput,
  ctx: ProcessingContext,
  options: InvokeStructuredLlmOptions<Input, Output>,
): Promise<StructuredRawResponse> {
  const generateOptions = options.generateOptions;
  const signal = options.executorOptions?.signal;
  const executorOptions = {
    ...options.executorOptions,
    signal:
      signal === undefined ? ctx.signal : AbortSignal.any([signal, ctx.signal]),
  };
  // Cada reintento del ejecutor es otra llamada facturable.
  const reserve = () => {
    if (options.budget?.tryReserveCall() === false) {
      throw new BudgetExhaustedError('LLM invocation budget is exhausted.');
    }
  };

  if (
    input.structuredOutput.mode === 'json_schema' &&
    supports(provider, 'structured_output') &&
    provider.generateStructured !== undefined
  ) {
    const structured = await executor.execute(
      provider,
      (attemptSignal) => {
        reserve();
        return provider.generateStructured!(
          {
            messages: input.messages,
            model: input.model,
            structuredOutput: input.structuredOutput,
          },
          { ...ctx, signal: attemptSignal },
          generateOptions,
        );
      },
      executorOptions,
    );
    return structured;
  }

  const instructions =
    input.structuredOutput.mode === 'instructions'
      ? buildInstructionModeStructuredPreamble(
          input.structuredOutput.instructions,
        )
      : buildInstructionModeStructuredPreamble(
          `Return JSON matching this JSON Schema:\n${JSON.stringify(input.structuredOutput.schema)}`,
        );

  const messages: LlmMessage[] = [
    ...input.messages,
    { role: 'system', content: instructions },
  ];

  const generated = await executor.execute(
    provider,
    (attemptSignal) => {
      reserve();
      return provider.generate(
        { messages, model: input.model },
        { ...ctx, signal: attemptSignal },
        generateOptions,
      );
    },
    executorOptions,
  );
  return {
    rawText: generated.text,
    usage: generated.usage,
    finishReason: generated.finishReason,
  };
}

export async function invokeStructuredLlm<Input, Output>(
  provider: LlmProvider,
  executor: ProviderExecutor,
  input: InvokeStructuredLlmInput,
  ctx: ProcessingContext,
  options: InvokeStructuredLlmOptions<Input, Output>,
): Promise<StructuredLlmInvocationResult<Output>> {
  const budget = options.budget;
  let tokenUsage = EMPTY_LLM_TOKEN_USAGE;
  let attempts = 0;
  let schemaRejectedAttempts = 0;
  let evidenceRejections = 0;
  const repairMaxAttempts =
    options.repairMaxAttempts ?? DEFAULT_STRUCTURED_REPAIR_ATTEMPTS;

  if (ctx.signal.aborted) {
    return buildResult<Output>('cancelled', undefined, {
      attempts,
      budget,
      tokenUsage,
      schemaRejectedAttempts,
      evidenceRejections,
    });
  }

  if (budget !== undefined && !budget.canInvoke()) {
    return buildResult<Output>('budget_exhausted', undefined, {
      attempts,
      budget,
      tokenUsage,
      schemaRejectedAttempts,
      evidenceRejections,
    });
  }

  if (
    input.structuredOutput.mode === 'json_schema' &&
    supports(provider, 'structured_output')
  ) {
    assertCapability(provider, 'structured_output');
  }

  let messages: LlmMessage[] = [...input.messages];
  let lastIssues: readonly ValidationIssue[] = [];

  const totalAttempts = 1 + repairMaxAttempts;
  while (attempts < totalAttempts) {
    if (ctx.signal.aborted) {
      return buildResult<Output>('cancelled', undefined, {
        attempts,
        budget,
        tokenUsage,
        schemaRejectedAttempts,
        evidenceRejections,
      });
    }
    if (budget !== undefined && !budget.canInvoke()) {
      return buildResult<Output>('budget_exhausted', undefined, {
        attempts,
        budget,
        tokenUsage,
        schemaRejectedAttempts,
        evidenceRejections,
      });
    }

    attempts += 1;
    let response: StructuredRawResponse;
    try {
      response = await callLlmForStructuredRaw(
        provider,
        executor,
        { ...input, messages },
        ctx,
        options,
      );
    } catch (error) {
      if (error instanceof BudgetExhaustedError) {
        return buildResult<Output>('budget_exhausted', undefined, {
          attempts,
          budget,
          tokenUsage,
          schemaRejectedAttempts,
          evidenceRejections,
        });
      }
      if (error instanceof KnowledgeGraphCancelledError) {
        return buildResult<Output>('cancelled', undefined, {
          attempts,
          budget,
          tokenUsage,
          schemaRejectedAttempts,
          evidenceRejections,
        });
      }
      throw error;
    }

    budget?.recordUsage(response.usage);
    tokenUsage = mergeLlmTokenUsage(tokenUsage, response.usage);

    if (response.finishReason === 'content_filter') {
      return buildResult<Output>('content_filtered', undefined, {
        attempts,
        budget,
        tokenUsage,
        schemaRejectedAttempts,
        evidenceRejections,
      });
    }

    let parsed: unknown;
    try {
      parsed = parseJsonFromModelText(response.rawText);
    } catch {
      schemaRejectedAttempts += 1;
      lastIssues = [{ path: '', reason: 'Model output is not valid JSON.' }];
      if (attempts < totalAttempts) {
        messages = formatRepairMessages(
          input.messages,
          response.rawText,
          lastIssues,
        );
        continue;
      }
      break;
    }

    const validated = validateStructuredModelValue(options.schema, parsed);
    if (!validated.ok) {
      schemaRejectedAttempts += 1;
      lastIssues = validated.issues;
      if (attempts < totalAttempts) {
        messages = formatRepairMessages(
          input.messages,
          response.rawText,
          lastIssues,
        );
        continue;
      }
      break;
    }

    const evidenceQuotes = collectEvidenceQuotes(
      validated.value,
      options.sourceTextForEvidence,
      options.extractEvidenceQuotes,
    );
    if (options.sourceTextForEvidence !== undefined && evidenceQuotes) {
      const missing = findQuotesMissingFromSource(
        options.sourceTextForEvidence,
        evidenceQuotes,
      );
      if (missing.length > 0) {
        evidenceRejections += missing.length;
        schemaRejectedAttempts += 1;
        lastIssues = missing;
        if (attempts < totalAttempts) {
          messages = formatRepairMessages(
            input.messages,
            response.rawText,
            lastIssues,
          );
          continue;
        }
        break;
      }
    }

    return buildResult<Output>('success', validated.value, {
      attempts,
      budget,
      tokenUsage,
      schemaRejectedAttempts,
      evidenceRejections,
    });
  }

  void lastIssues;
  return buildResult<Output>('validation_exhausted', undefined, {
    attempts,
    budget,
    tokenUsage,
    schemaRejectedAttempts,
    evidenceRejections,
  });
}

function collectEvidenceQuotes<T>(
  value: T,
  sourceText: string | undefined,
  extractor: EvidenceQuoteExtractor<T> | undefined,
): readonly VerifiableQuote[] | undefined {
  if (sourceText === undefined || extractor === undefined) {
    return undefined;
  }
  return extractor(value);
}

function buildResult<Output>(
  outcome: StructuredLlmOutcome,
  value: Output | undefined,
  stats: {
    readonly attempts: number;
    readonly budget: LlmInvocationBudgetTracker | undefined;
    readonly tokenUsage: LlmTokenUsage;
    readonly schemaRejectedAttempts: number;
    readonly evidenceRejections: number;
  },
): StructuredLlmInvocationResult<Output> {
  const report: StructuredLlmInvocationReport = {
    outcome,
    attempts: stats.attempts,
    budget: stats.budget?.snapshot() ?? {
      callsUsed: 0,
      tokensUsed: 0,
      maxCalls: null,
      maxTotalTokens: null,
      exhausted: false,
    },
    tokenUsage: stats.tokenUsage,
    schemaRejectedAttempts: stats.schemaRejectedAttempts,
    evidenceRejections: stats.evidenceRejections,
  };
  if (outcome === 'success' && value !== undefined) {
    return { value, report };
  }
  return { report };
}
