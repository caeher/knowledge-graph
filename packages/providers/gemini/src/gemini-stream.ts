import type {
  LlmFinishReason,
  LlmStreamEvent,
  LlmTokenUsage,
} from '@knowledge-graph/contracts';
import { EMPTY_LLM_TOKEN_USAGE } from '@knowledge-graph/contracts';

import type { GeminiGenerateResponse } from './gemini-types.js';

function mapFinishReason(value: string | undefined): LlmFinishReason {
  switch (value) {
    case 'STOP':
      return 'stop';
    case 'MAX_TOKENS':
      return 'length';
    case 'SAFETY':
    case 'RECITATION':
      return 'content_filter';
    default:
      return 'stop';
  }
}

function mapUsage(
  metadata: GeminiGenerateResponse['usageMetadata'],
): LlmTokenUsage {
  if (metadata === undefined) {
    return EMPTY_LLM_TOKEN_USAGE;
  }
  const promptTokens = metadata.promptTokenCount ?? 0;
  const completionTokens = metadata.candidatesTokenCount ?? 0;
  const totalTokens =
    metadata.totalTokenCount ?? promptTokens + completionTokens;
  return { promptTokens, completionTokens, totalTokens };
}

function extractCandidateText(response: GeminiGenerateResponse): string {
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  return parts.map((part) => part.text).join('');
}

export async function* parseGeminiSseStream(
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

        let chunk: GeminiGenerateResponse;
        try {
          chunk = JSON.parse(payload) as GeminiGenerateResponse;
        } catch {
          continue;
        }

        const text = extractCandidateText(chunk);
        if (text.length > 0) {
          yield { kind: 'text_delta', delta: text };
        }

        const candidateFinish = chunk.candidates?.[0]?.finishReason;
        if (candidateFinish !== undefined) {
          finishReason = mapFinishReason(candidateFinish);
        }

        const usage = mapUsage(chunk.usageMetadata);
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
