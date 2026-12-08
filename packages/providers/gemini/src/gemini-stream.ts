import {
  KnowledgeGraphProviderError,
  readSseData,
  type LlmFinishReason,
  type LlmStreamEvent,
  type LlmTokenUsage,
} from '@caeher/knowledge-graph-contracts';

import type { GeminiGenerateResponse } from './gemini-types.js';

const FILTERED_REASONS: ReadonlySet<string> = new Set([
  'SAFETY',
  'RECITATION',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'SPII',
  'LANGUAGE',
]);

/** Si se bloquea la petición no hay candidatos, solo `promptFeedback`. */
export function mapFinishReason(
  response: GeminiGenerateResponse,
): LlmFinishReason {
  const reason = response.candidates?.[0]?.finishReason;
  if (
    response.promptFeedback?.blockReason !== undefined ||
    FILTERED_REASONS.has(reason ?? '')
  ) {
    return 'content_filter';
  }
  return reason === 'MAX_TOKENS' ? 'length' : 'stop';
}

export function mapTokenUsage(
  metadata: GeminiGenerateResponse['usageMetadata'],
): LlmTokenUsage {
  const promptTokens = metadata?.promptTokenCount ?? 0;
  const completionTokens = metadata?.candidatesTokenCount ?? 0;
  const totalTokens =
    metadata?.totalTokenCount ?? promptTokens + completionTokens;
  return { promptTokens, completionTokens, totalTokens };
}

/** Texto de la respuesta, sin resúmenes de razonamiento ni partes no textuales. */
export function extractText(response: GeminiGenerateResponse): string {
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  return parts
    .map((part) => (part.thought === true ? '' : (part.text ?? '')))
    .join('');
}

export async function* parseGeminiSseStream(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<LlmStreamEvent> {
  let finishReason: LlmFinishReason = 'stop';

  for await (const payload of readSseData(body)) {
    let chunk: GeminiGenerateResponse;
    try {
      chunk = JSON.parse(payload) as GeminiGenerateResponse;
    } catch {
      continue;
    }
    if (chunk.error !== undefined) {
      throw new KnowledgeGraphProviderError(
        'Gemini stream reported an error.',
        { context: { body: JSON.stringify(chunk.error) }, retryable: true },
      );
    }

    const text = extractText(chunk);
    if (text !== '') {
      yield { kind: 'text_delta', delta: text };
    }
    const reason = mapFinishReason(chunk);
    if (reason !== 'stop') {
      finishReason = reason;
    }
    const usage = mapTokenUsage(chunk.usageMetadata);
    if (usage.totalTokens > 0) {
      yield { kind: 'usage', usage };
    }
  }

  yield { kind: 'done', finishReason };
}
