const OPAQUE_SCHEMES = /^(?:mailto:|tel:|javascript:|data:)/i;

export function resolveUrl(href: string, baseUrl: string | undefined): string {
  const trimmed = href.trim();
  if (
    trimmed === '' ||
    trimmed.startsWith('#') ||
    OPAQUE_SCHEMES.test(trimmed)
  ) {
    return trimmed;
  }
  if (baseUrl === undefined || baseUrl === '') {
    return trimmed;
  }
  try {
    return new URL(trimmed, baseUrl).href;
  } catch {
    return trimmed;
  }
}
