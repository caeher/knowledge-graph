import {
  KnowledgeGraphProviderError,
  readStreamLines,
  type LlmFinishReason,
  type LlmStreamEvent,
  type LlmTokenUsage,
} from '@caeher/knowledge-graph-contracts';

import type { OllamaChatResponse } from './ollama-types.js';

export function mapFinishReason(value: string | undefined): LlmFinishReason {
  return value === 'length' ? 'length' : 'stop';
}

export function mapUsage(response: OllamaChatResponse): LlmTokenUsage {
  const promptTokens = response.prompt_eval_count ?? 0;
  const completionTokens = response.eval_count ?? 0;
  return {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
  };
}

export async function* parseOllamaNdjsonStream(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<LlmStreamEvent> {
  let finishReason: LlmFinishReason = 'stop';

  for await (const line of readStreamLines(body)) {
    let chunk: OllamaChatResponse;
    try {
      chunk = JSON.parse(line) as OllamaChatResponse;
    } catch {
      continue;
    }
    if (chunk.error !== undefined) {
      throw new KnowledgeGraphProviderError(
        'Ollama stream reported an error.',
        { context: { body: JSON.stringify(chunk.error) }, retryable: true },
      );
    }

    const delta = chunk.message?.content ?? '';
    if (delta !== '') {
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

  yield { kind: 'done', finishReason };
}
