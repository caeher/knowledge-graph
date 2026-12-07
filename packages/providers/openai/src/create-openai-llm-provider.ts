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

import { mapOpenAiHttpError, throwIfAborted } from './openai-errors.js';
import { joinBaseUrl, resolveFetch } from './openai-http.js';
import {
  buildChatCompletionBody,
  buildStructuredChatCompletionBody,
  resolveModelId,
} from './openai-messages.js';
import { parseOpenAiSseStream } from './openai-stream.js';
import type {
  OpenAiChatCompletionRequest,
  OpenAiChatCompletionResponse,
  OpenAiCompatibleLlmOptions,
  OpenAiTokenUsage,
} from './openai-types.js';

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';

function mapTokenUsage(
  usage: OpenAiTokenUsage | undefined,
): LlmGenerateResult['usage'] {
  const promptTokens = usage?.prompt_tokens ?? 0;
  const completionTokens = usage?.completion_tokens ?? 0;
  const totalTokens = usage?.total_tokens ?? promptTokens + completionTokens;
  return { promptTokens, completionTokens, totalTokens };
}

function mapFinishReason(
  value: string | null | undefined,
): LlmGenerateResult['finishReason'] {
  switch (value) {
    case 'stop':
      return 'stop';
    case 'length':
      return 'length';
    case 'content_filter':
      return 'content_filter';
    case 'cancelled':
      return 'cancelled';
    default:
      return 'stop';
  }
}

export function createOpenAiCompatibleLlmProvider(
  options: OpenAiCompatibleLlmOptions,
): LlmProvider {
  const providerName = options.name ?? 'openai';
  const providerVersion = options.version ?? '0.0.0';
  const baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
  const fetchImpl = resolveFetch(options.fetch);

  async function resolveApiKey(): Promise<string> {
    const value = await options.apiKey.resolve();
    if (value.trim().length === 0) {
      throw new KnowledgeGraphConfigurationError(
        'OpenAI-compatible API key is empty after resolution.',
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

  async function postChatCompletion(
    body: OpenAiChatCompletionRequest,
    ctx: ProcessingContext,
    stream: boolean,
  ): Promise<Response> {
    throwIfAborted(ctx.signal);
    const apiKey = await resolveApiKey();
    const headers = new Headers({
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    });
    if (options.organization !== undefined) {
      headers.set('OpenAI-Organization', options.organization);
    }
    if (options.project !== undefined) {
      headers.set('OpenAI-Project', options.project);
    }
    const url = joinBaseUrl(baseUrl, 'chat/completions');
    const response = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...body, stream }),
      signal: ctx.signal,
    });
    if (!response.ok) {
      const errorBody = await response.text();
      mapOpenAiHttpError(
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
    const body = buildChatCompletionBody(input, model, generateOptions, false);
    const response = await postChatCompletion(body, ctx, false);
    const payload = (await response.json()) as OpenAiChatCompletionResponse;
    const choice = payload.choices?.[0];
    const text = choice?.message?.content ?? '';
    return {
      text,
      usage: mapTokenUsage(payload.usage),
      finishReason: mapFinishReason(choice?.finish_reason),
    };
  }

  const provider: LlmProvider = {
    name: providerName,
    version: providerVersion,
    kind: 'llm',
    execution: 'remote',
    capabilities: ['batch', 'streaming', 'structured_output'],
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

    async *generateStream(
      input: LlmGenerateInput,
      ctx: ProcessingContext,
      generateOptions?: LlmGenerateOptions,
    ) {
      const model = resolveModelId(input, options.defaultModel);
      const body = buildChatCompletionBody(input, model, generateOptions, true);
      const response = await postChatCompletion(body, ctx, true);
      if (response.body === null) {
        throw new KnowledgeGraphConfigurationError(
          'OpenAI-compatible streaming response has no body.',
        );
      }
      yield* parseOpenAiSseStream(response.body);
    },

    async generateStructured(
      input: LlmStructuredGenerateInput,
      ctx: ProcessingContext,
      generateOptions?: LlmGenerateOptions,
    ): Promise<LlmStructuredGenerateResult> {
      const model = resolveModelId(input, options.defaultModel);
      const body = buildStructuredChatCompletionBody(
        input,
        model,
        generateOptions,
        false,
      );
      const response = await postChatCompletion(body, ctx, false);
      const payload = (await response.json()) as OpenAiChatCompletionResponse;
      const choice = payload.choices?.[0];
      const rawText = choice?.message?.content ?? '';
      const parsed = parseJsonFromModelText(rawText);
      return {
        rawText,
        parsed,
        usage: mapTokenUsage(payload.usage),
        finishReason: mapFinishReason(choice?.finish_reason),
      };
    },
  };

  return provider;
}
