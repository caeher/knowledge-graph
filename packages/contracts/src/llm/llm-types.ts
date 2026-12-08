import type { JsonObject } from '@caeher/knowledge-graph-graph-model';

/** Esquema JSON portable para modos de salida estructurada nativos del proveedor. */
export type LlmJsonSchema = JsonObject;

export type LlmMessageRole = 'system' | 'user' | 'assistant';

export interface LlmMessage {
  readonly role: LlmMessageRole;
  readonly content: string;
}

export interface LlmModelDescriptor {
  readonly id: string;
  readonly contextWindowTokens?: number | undefined;
  readonly maxOutputTokens?: number | undefined;
}

export interface LlmGenerateInput {
  readonly messages: readonly LlmMessage[];
  readonly model?: string | undefined;
}

export interface LlmGenerateOptions {
  readonly maxOutputTokens?: number | undefined;
  readonly temperature?: number | undefined;
}

export interface LlmTokenUsage {
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly totalTokens: number;
}

export type LlmFinishReason =
  'stop' | 'length' | 'cancelled' | 'content_filter';

export interface LlmGenerateResult {
  readonly text: string;
  readonly usage: LlmTokenUsage;
  readonly finishReason: LlmFinishReason;
}

export interface LlmStreamTextDelta {
  readonly kind: 'text_delta';
  readonly delta: string;
}

export interface LlmStreamUsage {
  readonly kind: 'usage';
  readonly usage: LlmTokenUsage;
}

export interface LlmStreamDone {
  readonly kind: 'done';
  readonly finishReason: LlmFinishReason;
}

export type LlmStreamEvent =
  LlmStreamTextDelta | LlmStreamUsage | LlmStreamDone;

export interface LlmStructuredOutputJsonSchema {
  readonly mode: 'json_schema';
  readonly schema: LlmJsonSchema;
  readonly schemaName?: string | undefined;
}

export interface LlmStructuredOutputInstructions {
  readonly mode: 'instructions';
  readonly instructions: string;
}

export type LlmStructuredOutputConfig =
  LlmStructuredOutputJsonSchema | LlmStructuredOutputInstructions;

export interface LlmStructuredGenerateInput extends LlmGenerateInput {
  readonly structuredOutput: LlmStructuredOutputConfig;
}

export interface LlmStructuredGenerateResult {
  readonly rawText: string;
  /** `undefined` si el modelo no devolvió JSON; `rawText` conserva su respuesta. */
  readonly parsed: unknown;
  readonly usage: LlmTokenUsage;
  readonly finishReason: LlmFinishReason;
}

export const EMPTY_LLM_TOKEN_USAGE: LlmTokenUsage = {
  promptTokens: 0,
  completionTokens: 0,
  totalTokens: 0,
};

export function mergeLlmTokenUsage(
  left: LlmTokenUsage,
  right: LlmTokenUsage,
): LlmTokenUsage {
  return {
    promptTokens: left.promptTokens + right.promptTokens,
    completionTokens: left.completionTokens + right.completionTokens,
    totalTokens: left.totalTokens + right.totalTokens,
  };
}
