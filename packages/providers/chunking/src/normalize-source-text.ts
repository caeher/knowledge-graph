import { detectLanguage } from './detect-language.js';
import type {
  NormalizeSourceInput,
  NormalizedSource,
} from './chunking-types.js';

const graphemeSegmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : undefined;

function appendMappedChar(
  normalizedChars: string[],
  originalIndices: number[],
  character: string,
  originalIndex: number,
): void {
  for (let offset = 0; offset < character.length; offset += 1) {
    normalizedChars.push(character[offset]!);
    originalIndices.push(originalIndex);
  }
}

function readGraphemeAt(
  source: string,
  index: number,
): { readonly grapheme: string; readonly length: number } {
  if (graphemeSegmenter === undefined) {
    return { grapheme: source[index] ?? '', length: 1 };
  }
  for (const segment of graphemeSegmenter.segment(source.slice(index))) {
    return { grapheme: segment.segment, length: segment.segment.length };
  }
  return { grapheme: source[index] ?? '', length: 1 };
}

function isWhitespace(character: string): boolean {
  return character === ' ' || character === '\t' || character === '\n';
}

/**
 * Normaliza Unicode (NFKC), unifica saltos de línea, colapsa espacios,
 * une guiones de corte de línea y detecta idioma, conservando el mapa de
 * posiciones hacia el texto original.
 */
export function normalizeSourceText(
  input: NormalizeSourceInput,
): NormalizedSource {
  const source = input.source;
  const normalizedChars: string[] = [];
  const originalIndices: number[] = [];

  let index = 0;
  while (index < source.length) {
    if (source[index] === '\r') {
      const lineBreakStart = index;
      if (source[index + 1] === '\n') {
        index += 2;
      } else {
        index += 1;
      }
      appendMappedChar(normalizedChars, originalIndices, '\n', lineBreakStart);
      continue;
    }

    if (source[index] === '-' && source[index + 1] === '\n') {
      let lookahead = index + 2;
      while (lookahead < source.length && isWhitespace(source[lookahead]!)) {
        if (source[lookahead] === '\n') {
          break;
        }
        lookahead += 1;
      }
      const next = source[lookahead];
      if (next !== undefined && next !== '\n' && !isWhitespace(next)) {
        index = index + 1;
        while (index < source.length && source[index] !== '\n') {
          index += 1;
        }
        if (index < source.length && source[index] === '\n') {
          index += 1;
        }
        continue;
      }
    }

    const char = source[index]!;
    if (isWhitespace(char)) {
      const whitespaceStart = index;
      let sawNewline = char === '\n';
      index += 1;
      while (index < source.length) {
        const next = source[index]!;
        if (next === '\r') {
          sawNewline = true;
          if (source[index + 1] === '\n') {
            index += 2;
          } else {
            index += 1;
          }
          continue;
        }
        if (next === '\n') {
          sawNewline = true;
          index += 1;
          continue;
        }
        if (next === '\t' || next === ' ') {
          index += 1;
          continue;
        }
        break;
      }
      appendMappedChar(
        normalizedChars,
        originalIndices,
        sawNewline ? '\n' : ' ',
        whitespaceStart,
      );
      continue;
    }

    const { grapheme, length } = readGraphemeAt(source, index);
    appendMappedChar(
      normalizedChars,
      originalIndices,
      grapheme.normalize('NFKC'),
      index,
    );
    index += length;
  }

  const text = normalizedChars.join('');
  return {
    text,
    originalIndices,
    detectedLanguage: detectLanguage(text),
  };
}
