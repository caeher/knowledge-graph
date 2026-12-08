import {
  KnowledgeGraphConfigurationError,
  buildInstructionModeStructuredPreamble,
  type LlmGenerateInput,
  type LlmGenerateOptions,
  type LlmMessage,
  type LlmStructuredGenerateInput,
} from '@caeher/knowledge-graph-contracts';

import type { OllamaChatMessage, OllamaChatRequest } from './ollama-types.js';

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

function toOllamaMessages(
  messages: readonly LlmMessage[],
): OllamaChatMessage[] {
  return messages.map((message) => ({
    role: message.role,
    content: message.content,
  }));
}

function optionsFromGenerateOptions(
  options: LlmGenerateOptions | undefined,
): OllamaChatRequest['options'] | undefined {
  if (options === undefined) {
    return undefined;
  }
  const ollamaOptions: {
    temperature?: number;
    num_predict?: number;
  } = {};
  if (options.temperature !== undefined) {
    ollamaOptions.temperature = options.temperature;
  }
  if (options.maxOutputTokens !== undefined) {
    ollamaOptions.num_predict = options.maxOutputTokens;
  }
  return Object.keys(ollamaOptions).length > 0 ? ollamaOptions : undefined;
}

export function buildChatBody(
  input: LlmGenerateInput,
  model: string,
  options: LlmGenerateOptions | undefined,
  stream: boolean,
): OllamaChatRequest {
  const ollamaOptions = optionsFromGenerateOptions(options);
  return {
    model,
    messages: toOllamaMessages(input.messages),
    stream,
    ...(ollamaOptions !== undefined ? { options: ollamaOptions } : {}),
  };
}

export function buildStructuredChatBody(
  input: LlmStructuredGenerateInput,
  model: string,
  options: LlmGenerateOptions | undefined,
  stream: boolean,
): OllamaChatRequest {
  const structured = input.structuredOutput;
  const ollamaOptions = optionsFromGenerateOptions(options);
  switch (structured.mode) {
    case 'json_schema': {
      return {
        ...buildChatBody(input, model, options, stream),
        format: structured.schema,
      };
    }
    case 'instructions': {
      const preamble = buildInstructionModeStructuredPreamble(
        structured.instructions,
      );
      const messages: OllamaChatMessage[] = [
        { role: 'system', content: preamble },
        ...toOllamaMessages(input.messages),
      ];
      return {
        model,
        messages,
        stream,
        format: 'json',
        ...(ollamaOptions !== undefined ? { options: ollamaOptions } : {}),
      };
    }
    default: {
      const exhaustive: never = structured;
      throw new Error(`Unsupported structured mode: ${String(exhaustive)}`);
    }
  }
}
