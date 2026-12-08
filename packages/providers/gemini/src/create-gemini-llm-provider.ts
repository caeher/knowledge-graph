import {
  KnowledgeGraphConfigurationError,
  tryParseJsonFromModelText,
  type LlmGenerateInput,
  type LlmGenerateOptions,
  type LlmGenerateResult,
  type LlmProvider,
  type LlmStructuredGenerateInput,
  type LlmStructuredGenerateResult,
  type ProcessingContext,
  type ProviderContext,
  type ProviderHealthCheckResult,
} from '@caeher/knowledge-graph-contracts';

import { resolveGeminiCapabilities } from './gemini-capabilities.js';
import { mapGeminiHttpError, throwIfAborted } from './gemini-errors.js';
import { buildModelActionUrl, resolveFetch } from './gemini-http.js';
import {
  buildGenerateRequest,
  buildStructuredGenerateRequest,
  resolveModelId,
} from './gemini-messages.js';
import {
  extractText,
  mapFinishReason,
  mapTokenUsage,
  parseGeminiSseStream,
} from './gemini-stream.js';
import type {
  GeminiGenerateRequest,
  GeminiGenerateResponse,
  GeminiLlmOptions,
} from './gemini-types.js';

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com';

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
    return {
      text: extractText(payload),
      usage: mapTokenUsage(payload.usageMetadata),
      finishReason: mapFinishReason(payload),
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
    const rawText = extractText(payload);
    const parsed = tryParseJsonFromModelText(rawText);
    return {
      rawText,
      parsed,
      usage: mapTokenUsage(payload.usageMetadata),
      finishReason: mapFinishReason(payload),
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
