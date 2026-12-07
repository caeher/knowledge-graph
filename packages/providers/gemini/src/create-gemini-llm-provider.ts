import {
  KnowledgeGraphConfigurationError,
  parseJsonFromModelText,
  type LlmGenerateInput,
  type LlmGenerateOptions,
  type LlmGenerateResult,
  type LlmProvider,
  type LlmStructuredGenerateInput,
  type LlmStructuredGenerateResult,
  type ProcessingContext,
  type ProviderContext,
  type ProviderHealthCheckResult,
} from '@knowledge-graph/contracts';

import { resolveGeminiCapabilities } from './gemini-capabilities.js';
import { mapGeminiHttpError, throwIfAborted } from './gemini-errors.js';
import { buildModelActionUrl, resolveFetch } from './gemini-http.js';
import {
  buildGenerateRequest,
  buildStructuredGenerateRequest,
  resolveModelId,
} from './gemini-messages.js';
import { parseGeminiSseStream } from './gemini-stream.js';
import type {
  GeminiGenerateRequest,
  GeminiGenerateResponse,
  GeminiLlmOptions,
  GeminiUsageMetadata,
} from './gemini-types.js';

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com';

function mapTokenUsage(
  usage: GeminiUsageMetadata | undefined,
): LlmGenerateResult['usage'] {
  const promptTokens = usage?.promptTokenCount ?? 0;
  const completionTokens = usage?.candidatesTokenCount ?? 0;
  const totalTokens = usage?.totalTokenCount ?? promptTokens + completionTokens;
  return { promptTokens, completionTokens, totalTokens };
}

function mapFinishReason(
  value: string | undefined,
): LlmGenerateResult['finishReason'] {
  switch (value) {
    case 'STOP':
      return 'stop';
    case 'MAX_TOKENS':
      return 'length';
    case 'SAFETY':
    case 'RECITATION':
      return 'content_filter';
    default:
      return 'stop';
  }
}

function extractText(response: GeminiGenerateResponse): string {
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  return parts.map((part) => part.text).join('');
}

export function createGeminiLlmProvider(
  options: GeminiLlmOptions,
): LlmProvider {
  const providerName = options.name ?? 'gemini';
  const providerVersion = options.version ?? '0.0.0';
  const baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
  const fetchImpl = resolveFetch(options.fetch);
  const capabilities = resolveGeminiCapabilities(
    options.defaultModel,
    options.capabilities,
  );

  async function resolveApiKey(): Promise<string> {
    const value = await options.apiKey.resolve();
    if (value.trim().length === 0) {
      throw new KnowledgeGraphConfigurationError(
        'Gemini API key is empty after resolution.',
        {
          context: {
            provider: 'llm',
            name: providerName,
            secretId: options.apiKey.id,
          },
        },
      );
    }
    return value;
  }

  async function postGenerateContent(
    model: string,
    body: GeminiGenerateRequest,
    ctx: ProcessingContext,
    stream: boolean,
  ): Promise<Response> {
    throwIfAborted(ctx.signal);
    const apiKey = await resolveApiKey();
    const url = buildModelActionUrl(
      baseUrl,
      model,
      stream ? 'streamGenerateContent' : 'generateContent',
      stream,
    );
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'x-goog-api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: ctx.signal,
    });
    if (!response.ok) {
      const errorBody = await response.text();
      mapGeminiHttpError(
        providerName,
        response.status,
        errorBody,
        response.headers,
      );
    }
    return response;
  }

  async function generateInternal(
    input: LlmGenerateInput,
    ctx: ProcessingContext,
    generateOptions: LlmGenerateOptions | undefined,
  ): Promise<LlmGenerateResult> {
    const model = resolveModelId(input, options.defaultModel);
    const body = buildGenerateRequest(input, generateOptions);
    const response = await postGenerateContent(model, body, ctx, false);
    const payload = (await response.json()) as GeminiGenerateResponse;
    const candidate = payload.candidates?.[0];
    return {
      text: extractText(payload),
      usage: mapTokenUsage(payload.usageMetadata),
      finishReason: mapFinishReason(candidate?.finishReason),
    };
  }

  async function generateStructuredInternal(
    input: LlmStructuredGenerateInput,
    ctx: ProcessingContext,
    generateOptions: LlmGenerateOptions | undefined,
  ): Promise<LlmStructuredGenerateResult> {
    const model = resolveModelId(input, options.defaultModel);
    const body = buildStructuredGenerateRequest(input, generateOptions);
    const response = await postGenerateContent(model, body, ctx, false);
    const payload = (await response.json()) as GeminiGenerateResponse;
    const candidate = payload.candidates?.[0];
    const rawText = extractText(payload);
    const parsed = parseJsonFromModelText(rawText);
    return {
      rawText,
      parsed,
      usage: mapTokenUsage(payload.usageMetadata),
      finishReason: mapFinishReason(candidate?.finishReason),
    };
  }

  async function* generateStreamInternal(
    input: LlmGenerateInput,
    ctx: ProcessingContext,
    generateOptions?: LlmGenerateOptions,
  ) {
    const model = resolveModelId(input, options.defaultModel);
    const body = buildGenerateRequest(input, generateOptions);
    const response = await postGenerateContent(model, body, ctx, true);
    if (response.body === null) {
      throw new KnowledgeGraphConfigurationError(
        'Gemini streaming response has no body.',
      );
    }
    yield* parseGeminiSseStream(response.body);
  }

  const provider: LlmProvider = {
    name: providerName,
    version: providerVersion,
    kind: 'llm',
    execution: 'remote',
    capabilities: [...capabilities],
    defaultModel: options.defaultModel,
    models: options.models,

    async healthCheck(
      _context: ProviderContext,
    ): Promise<ProviderHealthCheckResult> {
      void _context;
      try {
        const apiKey = await resolveApiKey();
        if (apiKey.length === 0) {
          return { ok: false, message: 'API key resolves empty.' };
        }
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          message: error instanceof Error ? error.message : String(error),
        };
      }
    },

    generate: generateInternal,
  };

  if (capabilities.includes('streaming')) {
    provider.generateStream = generateStreamInternal;
  }
  if (capabilities.includes('structured_output')) {
    provider.generateStructured = generateStructuredInternal;
  }

  return provider;
}
