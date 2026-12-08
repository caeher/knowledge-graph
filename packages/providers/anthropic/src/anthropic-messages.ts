import {
  KnowledgeGraphConfigurationError,
  buildInstructionModeStructuredPreamble,
  type LlmGenerateInput,
  type LlmGenerateOptions,
  type LlmMessage,
  type LlmStructuredGenerateInput,
} from '@caeher/knowledge-graph-contracts';

import type {
  AnthropicMessageParam,
  AnthropicMessagesRequest,
} from './anthropic-types.js';

/** Incluye los tokens de razonamiento, activo por defecto en los modelos actuales. */
const DEFAULT_MAX_OUTPUT_TOKENS = 16_000;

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

function resolveMaxTokens(options: LlmGenerateOptions | undefined): number {
  return options?.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS;
}

function splitAnthropicMessages(messages: readonly LlmMessage[]): {
  readonly system: string | undefined;
  readonly messages: AnthropicMessageParam[];
} {
  const systemParts: string[] = [];
  const conversation: AnthropicMessageParam[] = [];

  for (const message of messages) {
    switch (message.role) {
      case 'system':
        systemParts.push(message.content);
        break;
      case 'user':
      case 'assistant':
        conversation.push({ role: message.role, content: message.content });
        break;
      default: {
        const exhaustive: never = message.role;
        throw new Error(`Unsupported message role: ${String(exhaustive)}`);
      }
    }
  }

  return {
    system: systemParts.length > 0 ? systemParts.join('\n\n') : undefined,
    messages: conversation,
  };
}

export function buildMessagesRequest(
  input: LlmGenerateInput,
  model: string,
  options: LlmGenerateOptions | undefined,
  stream: boolean,
): AnthropicMessagesRequest {
  const { system, messages } = splitAnthropicMessages(input.messages);
  return {
    model,
    max_tokens: resolveMaxTokens(options),
    messages,
    stream,
    ...(system !== undefined ? { system } : {}),
    ...(options?.temperature !== undefined
      ? { temperature: options.temperature }
      : {}),
  };
}

export function buildStructuredMessagesRequest(
  input: LlmStructuredGenerateInput,
  model: string,
  options: LlmGenerateOptions | undefined,
  stream: boolean,
): AnthropicMessagesRequest {
  const structured = input.structuredOutput;
  switch (structured.mode) {
    case 'json_schema': {
      return {
        ...buildMessagesRequest(input, model, options, stream),
        output_config: {
          format: { type: 'json_schema', schema: structured.schema },
        },
      };
    }
    case 'instructions': {
      const preamble = buildInstructionModeStructuredPreamble(
        structured.instructions,
      );
      const { system, messages } = splitAnthropicMessages(input.messages);
      const mergedSystem =
        system !== undefined ? `${preamble}\n\n${system}` : preamble;
      return {
        model,
        max_tokens: resolveMaxTokens(options),
        messages,
        stream,
        system: mergedSystem,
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
