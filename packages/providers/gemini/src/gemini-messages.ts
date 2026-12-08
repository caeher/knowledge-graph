import {
  KnowledgeGraphConfigurationError,
  buildInstructionModeStructuredPreamble,
  type LlmGenerateInput,
  type LlmGenerateOptions,
  type LlmMessage,
  type LlmStructuredGenerateInput,
} from '@caeher/knowledge-graph-contracts';

import type {
  GeminiContent,
  GeminiGenerateRequest,
  GeminiGenerationConfig,
} from './gemini-types.js';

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

function generationConfigFromOptions(
  options: LlmGenerateOptions | undefined,
): GeminiGenerationConfig | undefined {
  if (options === undefined) {
    return undefined;
  }
  const config: {
    maxOutputTokens?: number;
    temperature?: number;
  } = {};
  if (options.maxOutputTokens !== undefined) {
    config.maxOutputTokens = options.maxOutputTokens;
  }
  if (options.temperature !== undefined) {
    config.temperature = options.temperature;
  }
  return Object.keys(config).length > 0
    ? (config satisfies GeminiGenerationConfig)
    : undefined;
}

function splitGeminiPayload(messages: readonly LlmMessage[]): {
  readonly systemInstruction: GeminiGenerateRequest['systemInstruction'];
  readonly contents: GeminiContent[];
} {
  const systemParts: string[] = [];
  const contents: GeminiContent[] = [];

  for (const message of messages) {
    switch (message.role) {
      case 'system':
        systemParts.push(message.content);
        break;
      case 'user':
        contents.push({
          role: 'user',
          parts: [{ text: message.content }],
        });
        break;
      case 'assistant':
        contents.push({
          role: 'model',
          parts: [{ text: message.content }],
        });
        break;
      default: {
        const exhaustive: never = message.role;
        throw new Error(`Unsupported message role: ${String(exhaustive)}`);
      }
    }
  }

  return {
    systemInstruction:
      systemParts.length > 0
        ? { parts: [{ text: systemParts.join('\n\n') }] }
        : undefined,
    contents,
  };
}

export function buildGenerateRequest(
  input: LlmGenerateInput,
  options: LlmGenerateOptions | undefined,
): GeminiGenerateRequest {
  const { systemInstruction, contents } = splitGeminiPayload(input.messages);
  const generationConfig = generationConfigFromOptions(options);
  return {
    contents,
    ...(systemInstruction !== undefined ? { systemInstruction } : {}),
    ...(generationConfig !== undefined ? { generationConfig } : {}),
  };
}

export function buildStructuredGenerateRequest(
  input: LlmStructuredGenerateInput,
  options: LlmGenerateOptions | undefined,
): GeminiGenerateRequest {
  const structured = input.structuredOutput;
  const base = buildGenerateRequest(input, options);
  switch (structured.mode) {
    case 'json_schema': {
      return {
        ...base,
        generationConfig: {
          ...(base.generationConfig ?? {}),
          responseMimeType: 'application/json',
          responseJsonSchema: structured.schema,
        },
      };
    }
    case 'instructions': {
      const preamble = buildInstructionModeStructuredPreamble(
        structured.instructions,
      );
      const existingSystem = base.systemInstruction?.parts[0]?.text;
      const mergedSystem =
        existingSystem !== undefined
          ? `${preamble}\n\n${existingSystem}`
          : preamble;
      return {
        ...base,
        systemInstruction: { parts: [{ text: mergedSystem }] },
        generationConfig: {
          ...(base.generationConfig ?? {}),
          responseMimeType: 'application/json',
        },
      };
    }
    default: {
      const exhaustive: never = structured;
      throw new Error(`Unsupported structured mode: ${String(exhaustive)}`);
    }
  }
}
