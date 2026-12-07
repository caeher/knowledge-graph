import { formatIri, formatTurtleIri, formatTurtleTerm } from './encode.js';
import type { RdfQuad } from './terms.js';
import { PREFIXES } from './vocab.js';

export function quadsToTurtle(quads: readonly RdfQuad[]): string {
  const lines = Object.entries(PREFIXES).map(
    ([prefix, namespace]) => `@prefix ${prefix}: ${formatIri(namespace)} .`,
  );
  lines.push('');
  for (const item of quads) {
    lines.push(
      `${formatTurtleIri(item.subject)} ${formatTurtleIri(item.predicate)} ${formatTurtleTerm(item.object)} .`,
    );
  }
  return `${lines.join('\n')}\n`;
}
