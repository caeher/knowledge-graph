import type {
  LlmFinishReason,
  LlmStreamEvent,
  LlmTokenUsage,
} from '@knowledge-graph/contracts';
import { EMPTY_LLM_TOKEN_USAGE } from '@knowledge-graph/contracts';

import type { OllamaChatResponse } from './ollama-types.js';

function mapFinishReason(value: string | undefined): LlmFinishReason {
  switch (value) {
    case 'stop':
      return 'stop';
    case 'length':
      return 'length';
    default:
      return 'stop';
  }
}

function mapUsage(chunk: OllamaChatResponse): LlmTokenUsage {
  const promptTokens = chunk.prompt_eval_count ?? 0;
  const completionTokens = chunk.eval_count ?? 0;
  if (promptTokens === 0 && completionTokens === 0) {
    return EMPTY_LLM_TOKEN_USAGE;
  }
  return {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
  };
}

export async function* parseOllamaNdjsonStream(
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
        if (line.length === 0) {
          continue;
        }

        let chunk: OllamaChatResponse;
        try {
          chunk = JSON.parse(line) as OllamaChatResponse;
        } catch {
          continue;
        }

        const delta = chunk.message?.content;
        if (delta !== undefined && delta.length > 0) {
          yield { kind: 'text_delta', delta };
        }
        if (chunk.done_reason !== undefined) {
          finishReason = mapFinishReason(chunk.done_reason);
        }
        if (chunk.done === true) {
          const usage = mapUsage(chunk);
          if (usage.totalTokens > 0) {
            yield { kind: 'usage', usage };
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  yield { kind: 'done', finishReason };
}
