import {
  KnowledgeGraphProviderError,
  readSseData,
  type LlmFinishReason,
  type LlmStreamEvent,
  type LlmTokenUsage,
} from '@caeher/knowledge-graph-contracts';

import type { OpenAiStreamChunk, OpenAiTokenUsage } from './openai-types.js';

/** Un rechazo llega como `refusal` con `finish_reason: "stop"`. */
export function mapFinishReason(
  value: string | null | undefined,
  refusal?: string | null | undefined,
): LlmFinishReason {
  if (value === 'content_filter' || (refusal ?? '') !== '') {
    return 'content_filter';
  }
  return value === 'length' || value === 'cancelled' ? value : 'stop';
}

export function mapTokenUsage(
  usage: OpenAiTokenUsage | null | undefined,
): LlmTokenUsage {
  const promptTokens = usage?.prompt_tokens ?? 0;
  const completionTokens = usage?.completion_tokens ?? 0;
  const totalTokens = usage?.total_tokens ?? promptTokens + completionTokens;
  return { promptTokens, completionTokens, totalTokens };
}

export async function* parseOpenAiSseStream(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<LlmStreamEvent> {
  let finishReason: LlmFinishReason = 'stop';
  let refused = false;

  for await (const payload of readSseData(body)) {
    let chunk: OpenAiStreamChunk;
    try {
      chunk = JSON.parse(payload) as OpenAiStreamChunk;
    } catch {
      continue;
    }
    if (chunk.error !== undefined && chunk.error !== null) {
      throw new KnowledgeGraphProviderError(
        'OpenAI-compatible stream reported an error.',
        { context: { body: JSON.stringify(chunk.error) }, retryable: true },
      );
    }

    const choice = chunk.choices?.[0];
    const delta = choice?.delta?.content ?? '';
    if (delta !== '') {
      yield { kind: 'text_delta', delta };
    }
    refused ||= (choice?.delta?.refusal ?? '') !== '';
    if (choice?.finish_reason !== undefined && choice.finish_reason !== null) {
      finishReason = mapFinishReason(choice.finish_reason);
    }
    const usage = mapTokenUsage(chunk.usage);
    if (usage.totalTokens > 0) {
      yield { kind: 'usage', usage };
    }
  }

  yield {
    kind: 'done',
    finishReason: refused ? 'content_filter' : finishReason,
  };
}
