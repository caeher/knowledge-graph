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

import { resolveAnthropicCapabilities } from './anthropic-capabilities.js';
import { mapAnthropicHttpError, throwIfAborted } from './anthropic-errors.js';
import { joinBaseUrl, resolveFetch } from './anthropic-http.js';
import {
  buildMessagesRequest,
  buildStructuredMessagesRequest,
  resolveModelId,
} from './anthropic-messages.js';
import { parseAnthropicSseStream } from './anthropic-stream.js';
import type {
  AnthropicLlmOptions,
  AnthropicMessagesRequest,
  AnthropicMessagesResponse,
  AnthropicTokenUsage,
} from './anthropic-types.js';

const DEFAULT_BASE_URL = 'https://api.anthropic.com';
const DEFAULT_ANTHROPIC_VERSION = '2023-06-01';
const STRUCTURED_OUTPUTS_BETA = 'structured-outputs-2025-11-13';

function mapTokenUsage(
  usage: AnthropicTokenUsage | undefined,
): LlmGenerateResult['usage'] {
  const promptTokens = usage?.input_tokens ?? 0;
  const completionTokens = usage?.output_tokens ?? 0;
  return {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
  };
}

function mapFinishReason(
  value: string | null | undefined,
): LlmGenerateResult['finishReason'] {
  switch (value) {
    case 'end_turn':
    case 'stop_sequence':
      return 'stop';
    case 'max_tokens':
      return 'length';
    case 'content_filter':
      return 'content_filter';
    case 'cancelled':
      return 'cancelled';
    default:
      return 'stop';
  }
}

function extractText(response: AnthropicMessagesResponse): string {
  const blocks = response.content ?? [];
  return blocks
    .filter((block) => block.type === 'text' && block.text !== undefined)
    .map((block) => block.text ?? '')
    .join('');
}

function requestUsesStructuredOutput(body: AnthropicMessagesRequest): boolean {
  return body.output_format !== undefined;
}

export function createAnthropicLlmProvider(
  options: AnthropicLlmOptions,
): LlmProvider {
  const providerName = options.name ?? 'anthropic';
  const providerVersion = options.version ?? '0.0.0';
  const baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
  const anthropicVersion =
    options.anthropicVersion ?? DEFAULT_ANTHROPIC_VERSION;
  const fetchImpl = resolveFetch(options.fetch);
  const capabilities = resolveAnthropicCapabilities(
    options.defaultModel,
    options.capabilities,
  );

  async function resolveApiKey(): Promise<string> {
    const value = await options.apiKey.resolve();
    if (value.trim().length === 0) {
      throw new KnowledgeGraphConfigurationError(
        'Anthropic API key is empty after resolution.',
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

  async function postMessages(
    body: AnthropicMessagesRequest,
    ctx: ProcessingContext,
  ): Promise<Response> {
    throwIfAborted(ctx.signal);
    const apiKey = await resolveApiKey();
    const headers = new Headers({
      'x-api-key': apiKey,
      'anthropic-version': anthropicVersion,
      'Content-Type': 'application/json',
    });
    if (requestUsesStructuredOutput(body)) {
      headers.set('anthropic-beta', STRUCTURED_OUTPUTS_BETA);
    }
    const url = joinBaseUrl(baseUrl, 'v1/messages');
    const response = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: ctx.signal,
    });
    if (!response.ok) {
      const errorBody = await response.text();
      mapAnthropicHttpError(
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
    const body = buildMessagesRequest(input, model, generateOptions, false);
    const response = await postMessages(body, ctx);
    const payload = (await response.json()) as AnthropicMessagesResponse;
    return {
      text: extractText(payload),
      usage: mapTokenUsage(payload.usage),
      finishReason: mapFinishReason(payload.stop_reason),
    };
  }

  async function generateStructuredInternal(
    input: LlmStructuredGenerateInput,
    ctx: ProcessingContext,
    generateOptions: LlmGenerateOptions | undefined,
  ): Promise<LlmStructuredGenerateResult> {
    const model = resolveModelId(input, options.defaultModel);
    const body = buildStructuredMessagesRequest(
      input,
      model,
      generateOptions,
      false,
    );
    const response = await postMessages(body, ctx);
    const payload = (await response.json()) as AnthropicMessagesResponse;
    const rawText = extractText(payload);
    const parsed = parseJsonFromModelText(rawText);
    return {
      rawText,
      parsed,
      usage: mapTokenUsage(payload.usage),
      finishReason: mapFinishReason(payload.stop_reason),
    };
  }

  async function* generateStreamInternal(
    input: LlmGenerateInput,
    ctx: ProcessingContext,
    generateOptions?: LlmGenerateOptions,
  ) {
    const model = resolveModelId(input, options.defaultModel);
    const body = buildMessagesRequest(input, model, generateOptions, true);
    const response = await postMessages(body, ctx);
    if (response.body === null) {
      throw new KnowledgeGraphConfigurationError(
        'Anthropic streaming response has no body.',
      );
    }
    yield* parseAnthropicSseStream(response.body);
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
