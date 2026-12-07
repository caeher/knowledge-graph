const TOKEN_PATTERN = /[\p{L}\p{N}]+/gu;

export interface FoldedToken {
  readonly token: string;
  readonly folded: string;
  readonly start: number;
  readonly end: number;
}

/** Quita acentos y pasa a minúsculas según el idioma. */
export function foldText(text: string, locale = 'es'): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase(locale);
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

export function levenshteinAtMost(
  left: string,
  right: string,
  maxDistance: number,
): boolean {
  if (left === right) {
    return true;
  }
  if (Math.abs(left.length - right.length) > maxDistance) {
    return false;
  }
  const rows = left.length + 1;
  const cols = right.length + 1;
  let previous = Array.from({ length: cols }, (_, index) => index);
  for (let i = 1; i < rows; i += 1) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j < cols; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      const value = Math.min(
        (previous[j] ?? maxDistance + 1) + 1,
        (current[j - 1] ?? maxDistance + 1) + 1,
        (previous[j - 1] ?? maxDistance + 1) + cost,
      );
      current[j] = value;
      if (value < rowMin) {
        rowMin = value;
      }
    }
    if (rowMin > maxDistance) {
      return false;
    }
    previous = current;
  }
  return (previous[right.length] ?? maxDistance + 1) <= maxDistance;
}
