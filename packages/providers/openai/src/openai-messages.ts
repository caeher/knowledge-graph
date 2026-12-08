import {
  KnowledgeGraphConfigurationError,
  buildInstructionModeStructuredPreamble,
  type LlmGenerateInput,
  type LlmGenerateOptions,
  type LlmMessage,
  type LlmStructuredGenerateInput,
} from '@caeher/knowledge-graph-contracts';

import type {
  OpenAiChatCompletionRequest,
  OpenAiChatMessage,
} from './openai-types.js';

export function resolveModelId(
  input: LlmGenerateInput,
  defaultModel: string | undefined,
): string {
  const model = input.model ?? defaultModel;
  if (model === undefined || model.trim().length === 0) {
    throw new KnowledgeGraphConfigurationError(
      'LLM model is required; set defaultModel or pass input.model.',
    );
  }
  return model;
}

function toOpenAiMessages(
  messages: readonly LlmMessage[],
): OpenAiChatMessage[] {
  return messages.map((message) => ({
    role: message.role,
    content: message.content,
  }));
}

export function buildChatCompletionBody(
  input: LlmGenerateInput,
  model: string,
  options: LlmGenerateOptions | undefined,
  stream: boolean,
): OpenAiChatCompletionRequest {
  return {
    model,
    messages: toOpenAiMessages(input.messages),
    stream,
    ...(options?.maxOutputTokens !== undefined
      ? { max_tokens: options.maxOutputTokens }
      : {}),
    ...(options?.temperature !== undefined
      ? { temperature: options.temperature }
      : {}),
  };
}

export function buildStructuredChatCompletionBody(
  input: LlmStructuredGenerateInput,
  model: string,
  options: LlmGenerateOptions | undefined,
  stream: boolean,
): OpenAiChatCompletionRequest {
  const structured = input.structuredOutput;
  switch (structured.mode) {
    case 'json_schema': {
      return {
        ...buildChatCompletionBody(input, model, options, stream),
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: structured.schemaName ?? 'structured_output',
            schema: structured.schema,
            strict: true,
          },
        },
      };
    }
    case 'instructions': {
      const preamble = buildInstructionModeStructuredPreamble(
        structured.instructions,
      );
      const messages: OpenAiChatMessage[] = [
        { role: 'system', content: preamble },
        ...toOpenAiMessages(input.messages),
      ];
      return {
        model,
        messages,
        stream,
        response_format: { type: 'json_object' },
        ...(options?.maxOutputTokens !== undefined
          ? { max_tokens: options.maxOutputTokens }
          : {}),
        ...(options?.temperature !== undefined
          ? { temperature: options.temperature }
          : {}),
      };
    }
    default: {
      const exhaustive: never = structured;
      throw new Error(`Unsupported structured mode: ${String(exhaustive)}`);
    }
  }
}
