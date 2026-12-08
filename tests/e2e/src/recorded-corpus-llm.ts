import type {
  LlmGenerateInput,
  LlmGenerateResult,
  LlmProvider,
  LlmStructuredGenerateInput,
  LlmStructuredGenerateResult,
  ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

const EMPTY_USAGE = {
  promptTokens: 1,
  completionTokens: 1,
  totalTokens: 2,
} as const;

interface RecordedRelation {
  readonly source: string;
  readonly target: string;
  readonly type: string;
  readonly quote: string;
  readonly asserted: boolean;
}

function messagesText(
  input: LlmGenerateInput | LlmStructuredGenerateInput,
): string {
  return input.messages.map((message) => message.content).join('\n');
}

function payload(relationships: readonly RecordedRelation[]): {
  readonly relationships: readonly RecordedRelation[];
} {
  return { relationships };
}

function structured(
  relationships: readonly RecordedRelation[],
): LlmStructuredGenerateResult {
  const parsed = payload(relationships);
  return {
    rawText: JSON.stringify(parsed),
    parsed,
    usage: EMPTY_USAGE,
    finishReason: 'stop',
  };
}

/**
 * Respuestas grabadas del corpus: una relación válida y dos inválidas
 * (entidad inexistente y cita fabricada). Sin red ni claves.
 */
export function createCorpusRecordedLlmProvider(): LlmProvider {
  const answer = (
    input: LlmGenerateInput | LlmStructuredGenerateInput,
  ): LlmStructuredGenerateResult => {
    const text = messagesText(input);
    if (text.includes('React is written in JavaScript')) {
      return structured([
        {
          source: 'React',
          target: 'JavaScript',
          type: 'WRITTEN_IN',
          quote: 'React is written in JavaScript',
          asserted: true,
        },
        {
          source: 'Ghost',
          target: 'JavaScript',
          type: 'USES',
          quote: 'React is written in JavaScript',
          asserted: true,
        },
        {
          source: 'React',
          target: 'Vue',
          type: 'RELATED_TO',
          quote: 'this quote is not in the chunk',
          asserted: true,
        },
      ]);
    }
    return structured([]);
  };

  return {
    name: 'corpus-recorded-llm',
    version: '1.0.0',
    kind: 'llm',
    execution: 'local',
    capabilities: ['batch', 'structured_output'],
    async generate(
      input: LlmGenerateInput,
      ctx: ProcessingContext,
    ): Promise<LlmGenerateResult> {
      void ctx;
      const result = answer(input);
      return {
        text: result.rawText,
        usage: result.usage,
        finishReason: result.finishReason,
      };
    },
    async generateStructured(
      input: LlmStructuredGenerateInput,
      ctx: ProcessingContext,
    ): Promise<LlmStructuredGenerateResult> {
      void ctx;
      return answer(input);
    },
  };
}
