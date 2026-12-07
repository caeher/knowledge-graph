import type { ProcessingContext } from '../provider-context.js';
import type { LlmProvider } from './llm-provider.js';
import type {
  LlmGenerateInput,
  LlmGenerateOptions,
  LlmGenerateResult,
  LlmStructuredGenerateInput,
  LlmStructuredGenerateResult,
} from './llm-types.js';

export interface RecordedLlmQueueEntry {
  readonly generate?: LlmGenerateResult | undefined;
  readonly structured?: LlmStructuredGenerateResult | undefined;
}

export interface CreateRecordedLlmProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly capabilities?: LlmProvider['capabilities'];
  readonly defaultModel?: string | undefined;
  readonly queue: readonly RecordedLlmQueueEntry[];
}

/**
 * Provider determinista para pruebas: reproduce respuestas grabadas en orden,
 * sin acceso a red.
 */
export function createRecordedLlmProvider(
  options: CreateRecordedLlmProviderOptions,
): LlmProvider {
  let cursor = 0;

  const take = (): RecordedLlmQueueEntry => {
    const entry = options.queue[cursor];
    if (entry === undefined) {
      throw new Error(
        `Recorded LLM queue exhausted at index ${String(cursor)}.`,
      );
    }
    cursor += 1;
    return entry;
  };

  return {
    name: options.name ?? 'recorded-llm',
    version: options.version ?? '1.0.0',
    kind: 'llm',
    execution: 'local',
    capabilities: options.capabilities ?? ['batch', 'structured_output'],
    defaultModel: options.defaultModel,
    async generate(
      input: LlmGenerateInput,
      ctx: ProcessingContext,
      generateOptions?: LlmGenerateOptions,
    ): Promise<LlmGenerateResult> {
      void input;
      void ctx;
      void generateOptions;
      const entry = take();
      if (entry.generate === undefined) {
        throw new Error('Next recorded entry has no generate result.');
      }
      return entry.generate;
    },
    async generateStructured(
      input: LlmStructuredGenerateInput,
      ctx: ProcessingContext,
      generateOptions?: LlmGenerateOptions,
    ): Promise<LlmStructuredGenerateResult> {
      void input;
      void ctx;
      void generateOptions;
      const entry = take();
      if (entry.structured === undefined) {
        throw new Error('Next recorded entry has no structured result.');
      }
      return entry.structured;
    },
  };
}
