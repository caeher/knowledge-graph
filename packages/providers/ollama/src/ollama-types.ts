import type { LlmModelDescriptor } from '@caeher/knowledge-graph-contracts';

import type { FetchLike } from './ollama-http.js';

export interface OllamaLlmOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly baseUrl?: string | undefined;
  readonly defaultModel?: string | undefined;
  readonly models?: readonly LlmModelDescriptor[] | undefined;
  readonly fetch?: FetchLike | undefined;
  /**
   * Si es true (por defecto), `initialize` y `healthCheck` comprueban que el
   * modelo por defecto o el de cada llamada está presente en `/api/tags`.
   */
  readonly verifyModelAvailability?: boolean | undefined;
}

export interface OllamaChatMessage {
  readonly role: 'system' | 'user' | 'assistant';
  readonly content: string;
}

export interface OllamaChatRequest {
  readonly model: string;
  readonly messages: readonly OllamaChatMessage[];
  readonly stream?: boolean | undefined;
  readonly options?: {
    readonly temperature?: number | undefined;
    readonly num_predict?: number | undefined;
  };
  readonly format?: 'json' | Record<string, unknown> | undefined;
}

export interface OllamaChatResponse {
  readonly message?: { readonly role: string; readonly content: string };
  readonly error?: unknown;
  readonly done?: boolean | undefined;
  readonly done_reason?: string | undefined;
  readonly prompt_eval_count?: number | undefined;
  readonly eval_count?: number | undefined;
}

export interface OllamaTagsResponse {
  readonly models?: readonly { readonly name: string }[] | undefined;
}
