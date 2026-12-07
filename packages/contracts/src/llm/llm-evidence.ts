import type { ValidationIssue } from '../errors.js';
import { createStandardSchemaIssue } from '../validation.js';

export interface VerifiableQuote {
  readonly quote: string;
}

/**
 * Comprueba que cada cita aparece en el texto fuente (tras normalizar espacios).
 * Las citas inexistentes no deben propagarse al grafo.
 */
export function findQuotesMissingFromSource(
  sourceText: string,
  quotes: readonly VerifiableQuote[],
): readonly ValidationIssue[] {
  const normalizedSource = normalizeForQuoteSearch(sourceText);
  const issues: ValidationIssue[] = [];

  for (let index = 0; index < quotes.length; index += 1) {
    const quote = quotes[index]?.quote ?? '';
    const normalizedQuote = normalizeForQuoteSearch(quote);
    if (normalizedQuote.length === 0) {
      issues.push(
        createStandardSchemaIssue(
          `evidence[${String(index)}].quote`,
          'Evidence quote must be a non-empty string.',
        ),
      );
      continue;
    }
    if (!normalizedSource.includes(normalizedQuote)) {
      issues.push(
        createStandardSchemaIssue(
          `evidence[${String(index)}].quote`,
          'Quoted evidence was not found in the source text.',
        ),
      );
    }
  }

  return issues;
}

function normalizeForQuoteSearch(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}
