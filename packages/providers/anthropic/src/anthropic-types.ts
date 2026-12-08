import type {
  LlmCapability,
  LlmModelDescriptor,
  SecretRef,
} from '@caeher/knowledge-graph-contracts';

import type { FetchLike } from './anthropic-http.js';

export interface AnthropicLlmOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly apiKey: SecretRef;
  readonly baseUrl?: string | undefined;
  readonly anthropicVersion?: string | undefined;
  readonly defaultModel?: string | undefined;
  readonly models?: readonly LlmModelDescriptor[] | undefined;
  readonly fetch?: FetchLike | undefined;
  /** Capacidades explícitas; si se omiten, se infieren de {@link defaultModel}. */
  readonly capabilities?: readonly LlmCapability[] | undefined;
}

export interface AnthropicMessageParam {
  readonly role: 'user' | 'assistant';
  readonly content: string;
}

export interface AnthropicOutputJsonSchema {
  readonly type: 'json_schema';
  readonly schema: Record<string, unknown>;
}

export interface AnthropicMessagesRequest {
  readonly model: string;
  readonly max_tokens: number;
  readonly messages: readonly AnthropicMessageParam[];
  readonly system?: string | undefined;
  readonly stream?: boolean | undefined;
  readonly temperature?: number | undefined;
  readonly output_config?:
    { readonly format: AnthropicOutputJsonSchema } | undefined;
}

export interface AnthropicTokenUsage {
  readonly input_tokens?: number | undefined;
  readonly output_tokens?: number | undefined;
}

export interface AnthropicContentBlock {
  readonly type: string;
  readonly text?: string | undefined;
}

export interface AnthropicMessagesResponse {
  readonly content?: readonly AnthropicContentBlock[] | undefined;
  readonly stop_reason?: string | null | undefined;
  readonly usage?: AnthropicTokenUsage | undefined;
}

export interface AnthropicStreamEventPayload {
  readonly error?: { readonly type?: string; readonly message?: string };
  readonly type?: string | undefined;
  readonly delta?: {
    readonly type?: string | undefined;
    readonly text?: string | undefined;
    readonly stop_reason?: string | null | undefined;
  };
  readonly usage?: AnthropicTokenUsage | undefined;
  readonly message?: {
    readonly usage?: AnthropicTokenUsage | undefined;
  };
}
