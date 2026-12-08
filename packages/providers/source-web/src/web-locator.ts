import { KnowledgeGraphValidationError } from '@caeher/knowledge-graph-contracts';

/** Interpreta un localizador JSON y comprueba su forma. */
export function decodeLocator<T>(
  raw: string,
  isValid: (value: Partial<T>) => boolean,
): T {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = undefined;
  }
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !isValid(parsed as Partial<T>)
  ) {
    throw new KnowledgeGraphValidationError([
      { path: 'locator', reason: 'Invalid source document locator.' },
    ]);
  }
  return parsed as T;
}

export interface WebDocumentLocator {
  readonly kind: 'web';
  readonly url: string;
}

export function decodeWebLocator(raw: string): WebDocumentLocator {
  return decodeLocator<WebDocumentLocator>(
    raw,
    (value) => value.kind === 'web' && typeof value.url === 'string',
  );
}
