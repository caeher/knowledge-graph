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
  // `analysis` o `status` no son plurales.
  if (token.length <= 3 || /(?:ss|is|us)$/.test(token)) {
    return token;
  }
  if (token.endsWith('ies') && token.length > 4) {
    return `${token.slice(0, -3)}y`;
  }
  if (/(?:ss|x|zz|ch|sh)es$/.test(token)) {
    return token.slice(0, -2);
  }
  return token.endsWith('s') ? token.slice(0, -1) : token;
}

function singularizeSpanish(token: string): string {
  if (token.length <= 3 || !token.endsWith('s') || token.endsWith('ss')) {
    return token;
  }
  if (token.endsWith('ces') && token.length > 4) {
    return `${token.slice(0, -3)}z`;
  }
  // `entidades` → `entidad`, pero `nombres` → `nombre`: en español ninguna palabra
  // termina en un grupo de consonantes como `br`.
  if (token.length > 5 && /[aeiou][dlnry]es$/.test(token)) {
    return token.slice(0, -2);
  }
  return token.slice(0, -1);
}
