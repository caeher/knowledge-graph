import { canonicalizeTerm } from './canonicalize-term.js';

const TOKEN_PATTERN = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;

export interface SourceToken {
  readonly surface: string;
  readonly canonical: string;
  readonly start: number;
  readonly end: number;
}

/**
 * Tokeniza el texto fuente conservando offsets UTF-16.
 */
export function tokenizeSource(
  source: string,
  language: string,
): readonly SourceToken[] {
  const tokens: SourceToken[] = [];
  TOKEN_PATTERN.lastIndex = 0;
  let match = TOKEN_PATTERN.exec(source);
  while (match !== null) {
    const surface = match[0];
    const start = match.index;
    const end = start + surface.length;
    tokens.push({
      surface,
      canonical: canonicalizeTerm(surface, language),
      start,
      end,
    });
    match = TOKEN_PATTERN.exec(source);
  }
  return tokens;
}
