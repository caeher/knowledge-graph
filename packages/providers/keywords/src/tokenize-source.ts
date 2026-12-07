import { canonicalizeTerm } from './canonicalize-term.js';

const TOKEN_PATTERN =
  /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:['’][\p{L}\p{N}\p{M}]+)*/gu;
const SENTENCE_BREAK = /[.!?…。！？]|\n[^\S\n]*\r?\n/u;
/** Lo único que puede separar dos palabras de una misma expresión. */
const PHRASE_GAP = /^(?:\s+|-)$/u;

export interface SourceToken {
  readonly surface: string;
  readonly canonical: string;
  readonly start: number;
  readonly end: number;
  readonly sentence: number;
  /** Los n-gramas solo unen palabras del mismo tramo, sin puntuación entre ellas. */
  readonly phrase: number;
}

/**
 * Tokeniza el texto fuente conservando offsets UTF-16.
 */
export function tokenizeSource(
  source: string,
  language: string,
): readonly SourceToken[] {
  const tokens: SourceToken[] = [];
  let sentence = 0;
  let phrase = 0;
  let previousEnd: number | undefined;
  for (const match of source.matchAll(TOKEN_PATTERN)) {
    const surface = match[0];
    const start = match.index;
    if (previousEnd !== undefined) {
      const gap = source.slice(previousEnd, start);
      if (SENTENCE_BREAK.test(gap)) {
        sentence += 1;
        phrase += 1;
      } else if (!PHRASE_GAP.test(gap)) {
        phrase += 1;
      }
    }
    previousEnd = start + surface.length;
    tokens.push({
      surface,
      canonical: canonicalizeTerm(surface, language),
      start,
      end: previousEnd,
      sentence,
      phrase,
    });
  }
  return tokens;
}
