import type {
  LlmFinishReason,
  LlmStreamEvent,
  LlmTokenUsage,
} from '@knowledge-graph/contracts';
import { EMPTY_LLM_TOKEN_USAGE } from '@knowledge-graph/contracts';

import type { AnthropicStreamEventPayload } from './anthropic-types.js';

function mapFinishReason(value: string | null | undefined): LlmFinishReason {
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

function mapUsage(
  usage: AnthropicStreamEventPayload['usage'],
  promptFallback: number,
): LlmTokenUsage {
  if (usage === undefined) {
    return {
      ...EMPTY_LLM_TOKEN_USAGE,
      promptTokens: promptFallback,
    };
  }
  const promptTokens = usage.input_tokens ?? promptFallback;
  const completionTokens = usage.output_tokens ?? 0;
  return {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
  };
}

export async function* parseAnthropicSseStream(
  body: ReadableStream<Uint8Array>,
): AsyncIterable<LlmStreamEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finishReason: LlmFinishReason = 'stop';
  let promptTokens = 0;
  let latestUsage = EMPTY_LLM_TOKEN_USAGE;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      let lineBreak = buffer.indexOf('\n');
      while (lineBreak >= 0) {
        const line = buffer.slice(0, lineBreak).trim();
        buffer = buffer.slice(lineBreak + 1);
        lineBreak = buffer.indexOf('\n');

        if (!line.startsWith('data:')) {
          continue;
        }
        const payload = line.slice('data:'.length).trim();
        if (payload.length === 0) {
          continue;
        }

        let event: AnthropicStreamEventPayload;
        try {
          event = JSON.parse(payload) as AnthropicStreamEventPayload;
        } catch {
          continue;
        }

        if (event.type === 'message_start') {
          const inputTokens = event.message?.usage?.input_tokens ?? 0;
          if (inputTokens > 0) {
            promptTokens = inputTokens;
          }
        }

        if (
          event.type === 'content_block_delta' &&
          event.delta?.type === 'text_delta'
        ) {
          const text = event.delta.text ?? '';
          if (text.length > 0) {
            yield { kind: 'text_delta', delta: text };
          }
        }

        if (event.type === 'message_delta') {
          if (event.delta?.stop_reason !== undefined) {
            finishReason = mapFinishReason(event.delta.stop_reason);
          }
          if (event.usage !== undefined) {
            latestUsage = mapUsage(event.usage, promptTokens);
            yield { kind: 'usage', usage: latestUsage };
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (latestUsage.totalTokens === 0 && promptTokens > 0) {
    latestUsage = mapUsage(undefined, promptTokens);
  }

  yield { kind: 'done', finishReason };
}
