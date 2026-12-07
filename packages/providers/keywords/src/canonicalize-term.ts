const COMBINING_MARK = /\p{M}/gu;

/**
 * Normaliza acentos, mayúsculas y plurales simples para agrupar variantes.
 */
export function canonicalizeTerm(term: string, language: string): string {
  const lowered = term
    .toLowerCase()
    .normalize('NFD')
    .replace(COMBINING_MARK, '');
  const trimmed = lowered.trim();
  if (trimmed.length === 0) {
    return trimmed;
  }
  if (trimmed.includes(' ')) {
    return trimmed
      .split(/\s+/u)
      .map((part) => singularizeToken(part, language))
      .join(' ');
  }
  return singularizeToken(trimmed, language);
}

function singularizeToken(token: string, language: string): string {
  const lang = language.slice(0, 2);
  if (lang === 'es') {
    return singularizeSpanish(token);
  }
  if (lang === 'en') {
    return singularizeEnglish(token);
  }
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}

function singularizeEnglish(token: string): string {
  if (token.length <= 3) {
    return token;
  }
  if (token.endsWith('ies') && token.length > 4) {
    return `${token.slice(0, -3)}y`;
  }
  if (token.endsWith('es') && token.length > 4) {
    const stem = token.slice(0, -2);
    if (stem.endsWith('s') || stem.endsWith('x') || stem.endsWith('z')) {
      return stem;
    }
  }
  if (token.endsWith('s') && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}

function singularizeSpanish(token: string): string {
  if (token.length <= 3) {
    return token;
  }
  if (token.endsWith('ces') && token.length > 4) {
    return `${token.slice(0, -3)}z`;
  }
  if (token.endsWith('es') && token.length > 4) {
    const stem = token.slice(0, -2);
    if (
      stem.endsWith('a') ||
      stem.endsWith('e') ||
      stem.endsWith('i') ||
      stem.endsWith('o') ||
      stem.endsWith('u')
    ) {
      return stem;
    }
  }
  if (token.endsWith('s') && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}
