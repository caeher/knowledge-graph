const TOKEN_PATTERN = /[\p{L}\p{N}]+/gu;

/**
 * Tokeniza texto en términos canónicos en minúsculas (sin offsets; adecuado para BM25 y Jaccard).
 */
export function tokenizeForSimilarity(text: string): readonly string[] {
  const tokens: string[] = [];
  TOKEN_PATTERN.lastIndex = 0;
  let match = TOKEN_PATTERN.exec(text);
  while (match !== null) {
    tokens.push(match[0].toLowerCase());
    match = TOKEN_PATTERN.exec(text);
  }
  return tokens;
}
