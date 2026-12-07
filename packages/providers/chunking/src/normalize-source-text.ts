import type {
  NormalizeSourceInput,
  NormalizedSource,
} from './chunking-types.js';
import { detectLanguage } from './detect-language.js';
import { iterateGraphemes } from './graphemes.js';

/** Guion que parte una palabra al final de línea, con la sangría de la siguiente. */
const LINE_HYPHENATION =
  /(?<=\p{L})-[^\S\r\n]*(?:\r\n|\r|\n)[^\S\r\n]*(?=\p{Ll})/gu;

/**
 * Normaliza Unicode (NFKC), unifica saltos de línea, colapsa espacios,
 * une guiones de corte de línea y detecta idioma, conservando el mapa de
 * posiciones hacia el texto original.
 */
export function normalizeSourceText(
  input: NormalizeSourceInput,
): NormalizedSource {
  const { source } = input;
  const hyphenations = Array.from(
    source.matchAll(LINE_HYPHENATION),
    (match) => ({
      start: match.index,
      end: match.index + match[0].length,
    }),
  );
  const parts: string[] = [];
  const originalIndices: number[] = [];
  const append = (value: string, originalIndex: number) => {
    parts.push(value);
    for (let offset = 0; offset < value.length; offset += 1) {
      originalIndices.push(originalIndex);
    }
  };

  let hyphenation = 0;
  let space: { index: number; newline: boolean } | undefined;
  const flushSpace = () => {
    if (space !== undefined) {
      append(space.newline ? '\n' : ' ', space.index);
      space = undefined;
    }
  };
  for (const { grapheme, index } of iterateGraphemes(source)) {
    while (
      hyphenations[hyphenation] &&
      hyphenations[hyphenation]!.end <= index
    ) {
      hyphenation += 1;
    }
    if (index >= (hyphenations[hyphenation]?.start ?? Infinity)) {
      continue;
    }
    if (/^\s+$/u.test(grapheme)) {
      space ??= { index, newline: false };
      space.newline ||= /[\r\n]/.test(grapheme);
      continue;
    }
    flushSpace();
    append(grapheme.normalize('NFKC'), index);
  }
  flushSpace();

  const text = parts.join('');
  return { text, originalIndices, detectedLanguage: detectLanguage(text) };
}
