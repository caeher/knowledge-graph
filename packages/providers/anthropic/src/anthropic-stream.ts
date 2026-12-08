import {
  KnowledgeGraphProviderError,
  readSseData,
  type LlmFinishReason,
  type LlmStreamEvent,
  type LlmTokenUsage,
} from '@caeher/knowledge-graph-contracts';

import type {
  AnthropicStreamEventPayload,
  AnthropicTokenUsage,
} from './anthropic-types.js';

const NON_RETRYABLE_ERRORS: ReadonlySet<string> = new Set([
  'invalid_request_error',
  'authentication_error',
  'permission_error',
  'not_found_error',
  'request_too_large',
]);

export function mapFinishReason(
  value: string | null | undefined,
): LlmFinishReason {
  switch (value) {
    case 'max_tokens':
    case 'model_context_window_exceeded':
      return 'length';
    case 'refusal':
      return 'content_filter';
    default:
      return 'stop';
  }
}

export function mapTokenUsage(
  usage: AnthropicTokenUsage | undefined,
  promptFallback = 0,
): LlmTokenUsage {
  const promptTokens = usage?.input_tokens ?? promptFallback;
  const completionTokens = usage?.output_tokens ?? 0;
  return {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
  };
}

export async function* parseAnthropicSseStream(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<LlmStreamEvent> {
  let finishReason: LlmFinishReason = 'stop';
  let promptTokens = 0;

  for await (const payload of readSseData(body)) {
    let event: AnthropicStreamEventPayload;
    try {
      event = JSON.parse(payload) as AnthropicStreamEventPayload;
    } catch {
      continue;
    }

    switch (event.type) {
      case 'error':
        // Puede llegar tras un 200, por ejemplo por sobrecarga.
        throw new KnowledgeGraphProviderError(
          'Anthropic stream reported an error.',
          {
            context: { errorType: event.error?.type, body: payload },
            retryable: !NON_RETRYABLE_ERRORS.has(event.error?.type ?? ''),
          },
        );
      case 'message_start':
        promptTokens = event.message?.usage?.input_tokens ?? 0;
        break;
      case 'content_block_delta':
        if (event.delta?.type === 'text_delta' && event.delta.text) {
          yield { kind: 'text_delta', delta: event.delta.text };
        }
        break;
      case 'message_delta':
        if (event.delta?.stop_reason !== undefined) {
          finishReason = mapFinishReason(event.delta.stop_reason);
        }
        if (event.usage !== undefined) {
          yield {
            kind: 'usage',
            usage: mapTokenUsage(event.usage, promptTokens),
          };
        }
        break;
      default:
        break;
    }
  }

  yield { kind: 'done', finishReason };
}
