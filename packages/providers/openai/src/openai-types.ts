import type {
  LlmModelDescriptor,
  SecretRef,
} from '@caeher/knowledge-graph-contracts';

import type { FetchLike } from './openai-http.js';

export interface OpenAiCompatibleLlmOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly apiKey: SecretRef;
  readonly baseUrl?: string | undefined;
  readonly defaultModel?: string | undefined;
  readonly models?: readonly LlmModelDescriptor[] | undefined;
  readonly fetch?: FetchLike | undefined;
  readonly organization?: string | undefined;
  readonly project?: string | undefined;
}

export interface OpenAiChatMessage {
  readonly role: 'system' | 'user' | 'assistant';
  readonly content: string;
}

export interface OpenAiChatCompletionRequest {
  readonly model: string;
  readonly messages: readonly OpenAiChatMessage[];
  readonly max_tokens?: number | undefined;
  readonly temperature?: number | undefined;
  readonly stream?: boolean | undefined;
  readonly response_format?:
    | {
        readonly type: 'json_schema';
        readonly json_schema: {
          readonly name: string;
          readonly schema: Record<string, unknown>;
          readonly strict?: boolean | undefined;
        };
      }
    | {
        readonly type: 'json_object';
      }
    | undefined;
}

export interface OpenAiTokenUsage {
  readonly prompt_tokens?: number | undefined;
  readonly completion_tokens?: number | undefined;
  readonly total_tokens?: number | undefined;
}

export interface OpenAiChatCompletionChoice {
  readonly index?: number | undefined;
  readonly message?: {
    readonly role: string;
    readonly content: string | null;
    readonly refusal?: string | null | undefined;
  };
  readonly finish_reason?: string | null | undefined;
}

export interface OpenAiChatCompletionResponse {
  readonly choices?: readonly OpenAiChatCompletionChoice[] | undefined;
  readonly usage?: OpenAiTokenUsage | undefined;
}

export interface OpenAiStreamDeltaChoice {
  readonly index?: number | undefined;
  readonly delta?: {
    readonly content?: string | null | undefined;
    readonly refusal?: string | null | undefined;
  };
  readonly finish_reason?: string | null | undefined;
}

export interface OpenAiStreamChunk {
  readonly error?: unknown;
  readonly choices?: readonly OpenAiStreamDeltaChoice[] | undefined;
  readonly usage?: OpenAiTokenUsage | null | undefined;
}
