import type {
  LlmCapability,
  LlmModelDescriptor,
  SecretRef,
} from '@caeher/knowledge-graph-contracts';

import type { FetchLike } from './gemini-http.js';

export interface GeminiLlmOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly apiKey: SecretRef;
  readonly baseUrl?: string | undefined;
  readonly defaultModel?: string | undefined;
  readonly models?: readonly LlmModelDescriptor[] | undefined;
  readonly fetch?: FetchLike | undefined;
  /** Capacidades explícitas; si se omiten, se infieren de {@link defaultModel}. */
  readonly capabilities?: readonly LlmCapability[] | undefined;
}

export interface GeminiPart {
  readonly text: string;
}

export interface GeminiContent {
  readonly role?: 'user' | 'model' | undefined;
  readonly parts: readonly GeminiPart[];
}

export interface GeminiGenerationConfig {
  readonly maxOutputTokens?: number | undefined;
  readonly temperature?: number | undefined;
  readonly responseMimeType?: string | undefined;
  /** JSON Schema estándar; `responseSchema` solo admite un subconjunto de OpenAPI. */
  readonly responseJsonSchema?: Record<string, unknown> | undefined;
}

export interface GeminiGenerateRequest {
  readonly contents: readonly GeminiContent[];
  readonly systemInstruction?:
    { readonly parts: readonly GeminiPart[] } | undefined;
  readonly generationConfig?: GeminiGenerationConfig | undefined;
}

export interface GeminiUsageMetadata {
  readonly promptTokenCount?: number | undefined;
  readonly candidatesTokenCount?: number | undefined;
  readonly totalTokenCount?: number | undefined;
}

export interface GeminiResponsePart {
  readonly text?: string | undefined;
  readonly thought?: boolean | undefined;
}

export interface GeminiCandidate {
  readonly content?: {
    readonly parts?: readonly GeminiResponsePart[] | undefined;
    readonly role?: string | undefined;
  };
  readonly finishReason?: string | undefined;
}

export interface GeminiGenerateResponse {
  readonly candidates?: readonly GeminiCandidate[] | undefined;
  readonly promptFeedback?: { readonly blockReason?: string } | undefined;
  readonly error?: unknown;
  readonly usageMetadata?: GeminiUsageMetadata | undefined;
}
