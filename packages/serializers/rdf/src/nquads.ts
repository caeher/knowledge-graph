import { formatIri, formatTerm } from './encode.js';
import type { RdfQuad } from './terms.js';

export function quadsToNQuads(quads: readonly RdfQuad[]): string {
  return `${quads
    .map(
      (item) =>
        `${formatIri(item.subject)} ${formatIri(item.predicate)} ${formatTerm(item.object)} ${formatIri(item.graph)} .`,
    )
    .join('\n')}\n`;
}
