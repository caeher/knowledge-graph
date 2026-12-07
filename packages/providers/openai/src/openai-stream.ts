import type {
  LlmFinishReason,
  LlmStreamEvent,
  LlmTokenUsage,
} from '@knowledge-graph/contracts';
import { EMPTY_LLM_TOKEN_USAGE } from '@knowledge-graph/contracts';

import type { OpenAiStreamChunk } from './openai-types.js';

function mapFinishReason(value: string | null | undefined): LlmFinishReason {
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

function mapUsage(usage: OpenAiStreamChunk['usage']): LlmTokenUsage {
  if (usage === undefined) {
    return EMPTY_LLM_TOKEN_USAGE;
  }
  const promptTokens = usage.prompt_tokens ?? 0;
  const completionTokens = usage.completion_tokens ?? 0;
  const totalTokens = usage.total_tokens ?? promptTokens + completionTokens;
  return { promptTokens, completionTokens, totalTokens };
}

export async function* parseOpenAiSseStream(
  body: ReadableStream<Uint8Array>,
): AsyncIterable<LlmStreamEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finishReason: LlmFinishReason = 'stop';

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
        if (payload.length === 0 || payload === '[DONE]') {
          continue;
        }

        let chunk: OpenAiStreamChunk;
        try {
          chunk = JSON.parse(payload) as OpenAiStreamChunk;
        } catch {
          continue;
        }

        const choice = chunk.choices?.[0];
        const delta = choice?.delta?.content;
        if (delta !== undefined && delta.length > 0) {
          yield { kind: 'text_delta', delta };
        }
        if (
          choice?.finish_reason !== undefined &&
          choice.finish_reason !== null
        ) {
          finishReason = mapFinishReason(choice.finish_reason);
        }
        const usage = mapUsage(chunk.usage);
        if (usage.totalTokens > 0) {
          yield { kind: 'usage', usage };
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  yield { kind: 'done', finishReason };
}
