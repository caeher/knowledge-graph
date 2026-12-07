// Las marcas combinantes forman parte de la palabra (texto NFD, hindi, tailandés).
const TOKEN_PATTERN = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu;

export interface FoldedToken {
  readonly token: string;
  readonly folded: string;
  readonly start: number;
  readonly end: number;
}

/** Quita acentos y pasa a minúsculas según el idioma. */
export function foldText(text: string, locale = 'es'): string {
  // Solo diacríticos: otras marcas son vocales en alfabetos como el devanagari.
  return text
    .normalize('NFC')
    .toLocaleLowerCase(locale)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC');
}

export function tokenizeFolded(
  text: string,
  locale = 'es',
): readonly FoldedToken[] {
  const tokens: FoldedToken[] = [];
  TOKEN_PATTERN.lastIndex = 0;
  let match = TOKEN_PATTERN.exec(text);
  while (match !== null) {
    const token = match[0];
    tokens.push({
      token,
      folded: foldText(token, locale),
      start: match.index,
      end: match.index + token.length,
    });
    match = TOKEN_PATTERN.exec(text);
  }
  return tokens;
}

/** Distancia de edición, o `undefined` si supera `maxDistance`. */
export function boundedLevenshtein(
  left: string,
  right: string,
  maxDistance: number,
): number | undefined {
  if (left === right) {
    return 0;
  }
  if (Math.abs(left.length - right.length) > maxDistance) {
    return undefined;
  }
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= right.length; j += 1) {
      current[j] = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + (left[i - 1] === right[j - 1] ? 0 : 1),
      );
    }
    if (Math.min(...current) > maxDistance) {
      return undefined;
    }
    previous = current;
  }
  const distance = previous[right.length]!;
  return distance <= maxDistance ? distance : undefined;
}
