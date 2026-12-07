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

import {
  mapOllamaHttpError,
  throwIfAborted,
  throwIfModelMissing,
} from './ollama-errors.js';
import { joinBaseUrl, resolveFetch } from './ollama-http.js';
import {
  buildChatBody,
  buildStructuredChatBody,
  resolveModelId,
} from './ollama-messages.js';
import { listOllamaModelNames } from './ollama-models.js';
import { parseOllamaNdjsonStream } from './ollama-stream.js';
import type {
  OllamaChatRequest,
  OllamaChatResponse,
  OllamaLlmOptions,
} from './ollama-types.js';

const DEFAULT_BASE_URL = 'http://127.0.0.1:11434';

function mapUsage(response: OllamaChatResponse): LlmGenerateResult['usage'] {
  const promptTokens = response.prompt_eval_count ?? 0;
  const completionTokens = response.eval_count ?? 0;
  return {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
  };
}

function mapFinishReason(
  value: string | undefined,
): LlmGenerateResult['finishReason'] {
  switch (value) {
    case 'stop':
      return 'stop';
    case 'length':
      return 'length';
    default:
      return 'stop';
  }
}

export function createOllamaLlmProvider(
  options: OllamaLlmOptions,
): LlmProvider {
  const providerName = options.name ?? 'ollama';
  const providerVersion = options.version ?? '0.0.0';
  const baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
  const fetchImpl = resolveFetch(options.fetch);
  const verifyModelAvailability = options.verifyModelAvailability ?? true;

  async function ensureModelAvailable(
    model: string,
    ctx: ProcessingContext,
  ): Promise<void> {
    if (!verifyModelAvailability) {
      return;
    }
    const available = await listOllamaModelNames(
      fetchImpl,
      baseUrl,
      providerName,
      ctx,
    );
    throwIfModelMissing(providerName, model, available);
  }

  async function postChat(
    body: OllamaChatRequest,
    ctx: ProcessingContext,
    stream: boolean,
  ): Promise<Response> {
    throwIfAborted(ctx.signal);
    await ensureModelAvailable(body.model, ctx);
    const url = joinBaseUrl(baseUrl, 'api/chat');
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, stream }),
      signal: ctx.signal,
    });
    if (!response.ok) {
      const errorBody = await response.text();
      mapOllamaHttpError(providerName, response.status, errorBody);
    }
    return response;
  }

  async function generateInternal(
    input: LlmGenerateInput,
    ctx: ProcessingContext,
    generateOptions: LlmGenerateOptions | undefined,
  ): Promise<LlmGenerateResult> {
    const model = resolveModelId(input, options.defaultModel);
    const body = buildChatBody(input, model, generateOptions, false);
    const response = await postChat(body, ctx, false);
    const payload = (await response.json()) as OllamaChatResponse;
    return {
      text: payload.message?.content ?? '',
      usage: mapUsage(payload),
      finishReason: mapFinishReason(payload.done_reason),
    };
  }

  const provider: LlmProvider = {
    name: providerName,
    version: providerVersion,
    kind: 'llm',
    execution: 'local',
    capabilities: ['batch', 'streaming', 'structured_output'],
    defaultModel: options.defaultModel,
    models: options.models,

    async initialize(context: ProviderContext): Promise<void> {
      if (options.defaultModel === undefined || !verifyModelAvailability) {
        return;
      }
      const ctx: ProcessingContext = {
        signal: new AbortController().signal,
        workspace: { root: 'ollama-init' },
        executionId: 'initialize',
        logger: context.logger,
      };
      await ensureModelAvailable(options.defaultModel, ctx);
    },

    async healthCheck(
      context: ProviderContext,
    ): Promise<ProviderHealthCheckResult> {
      const ctx: ProcessingContext = {
        signal: new AbortController().signal,
        workspace: { root: 'ollama-health' },
        executionId: 'health-check',
        logger: context.logger,
      };
      try {
        const available = await listOllamaModelNames(
          fetchImpl,
          baseUrl,
          providerName,
          ctx,
        );
        if (options.defaultModel !== undefined && verifyModelAvailability) {
          const names = available;
          const model = options.defaultModel;
          const ok = names.some(
            (name) => name === model || name.startsWith(`${model}:`),
          );
          if (!ok) {
            return {
              ok: false,
              message: `Model "${model}" is not in /api/tags.`,
            };
          }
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
      const body = buildChatBody(input, model, generateOptions, true);
      const response = await postChat(body, ctx, true);
      if (response.body === null) {
        throw new KnowledgeGraphConfigurationError(
          'Ollama streaming response has no body.',
        );
      }
      yield* parseOllamaNdjsonStream(response.body);
    },

    async generateStructured(
      input: LlmStructuredGenerateInput,
      ctx: ProcessingContext,
      generateOptions?: LlmGenerateOptions,
    ): Promise<LlmStructuredGenerateResult> {
      const model = resolveModelId(input, options.defaultModel);
      const body = buildStructuredChatBody(
        input,
        model,
        generateOptions,
        false,
      );
      const response = await postChat(body, ctx, false);
      const payload = (await response.json()) as OllamaChatResponse;
      const rawText = payload.message?.content ?? '';
      const parsed = parseJsonFromModelText(rawText);
      return {
        rawText,
        parsed,
        usage: mapUsage(payload),
        finishReason: mapFinishReason(payload.done_reason),
      };
    },
  };

  return provider;
}
