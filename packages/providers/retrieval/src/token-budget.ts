import type { RetrievalHit } from './retrieval-types.js';

export const DEFAULT_TOKEN_BUDGET = 512;

/** Aproximación local: ~1 token cada 4 caracteres UTF-16. */
export function countTokens(text: string): number {
  if (text.length === 0) {
    return 0;
  }
  return Math.max(1, Math.ceil(text.length / 4));
}

export function packHits(
  hits: readonly RetrievalHit[],
  tokenBudget: number,
): { readonly hits: readonly RetrievalHit[]; readonly tokenCount: number } {
  const packed: RetrievalHit[] = [];
  let tokenCount = 0;
  for (const hit of hits) {
    const cost = countTokens(hit.text);
    if (tokenCount + cost > tokenBudget) {
      continue;
    }
    packed.push(hit);
    tokenCount += cost;
  }
  return { hits: packed, tokenCount };
}
