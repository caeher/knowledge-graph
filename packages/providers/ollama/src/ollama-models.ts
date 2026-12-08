import type { ProcessingContext } from '@caeher/knowledge-graph-contracts';

import { mapOllamaHttpError } from './ollama-errors.js';
import { joinBaseUrl, type FetchLike } from './ollama-http.js';
import type { OllamaTagsResponse } from './ollama-types.js';

export async function listOllamaModelNames(
  fetchImpl: FetchLike,
  baseUrl: string,
  providerName: string,
  ctx: ProcessingContext,
): Promise<string[]> {
  const url = joinBaseUrl(baseUrl, 'api/tags');
  const response = await fetchImpl(url, {
    method: 'GET',
    signal: ctx.signal,
  });
  if (!response.ok) {
    const body = await response.text();
    mapOllamaHttpError(providerName, response.status, body);
  }
  const payload = (await response.json()) as OllamaTagsResponse;
  return (payload.models ?? []).map((entry) => entry.name);
}
