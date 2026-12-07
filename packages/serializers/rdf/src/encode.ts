import type { RdfTerm } from './terms.js';
import { PREFIXES } from './vocab.js';

export function escapeLiteral(value: string): string {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll('"', '\\"')
    .replaceAll('\n', '\\n')
    .replaceAll('\r', '\\r')
    .replaceAll('\t', '\\t');
}

export function formatIri(iri: string): string {
  return `<${iri.replaceAll(/[<>"{}|^`\\]/g, (char) => encodeURIComponent(char))}>`;
}

export function formatTerm(term: RdfTerm): string {
  switch (term.termType) {
    case 'NamedNode':
      return formatIri(term.value);
    case 'Literal':
      return `"${escapeLiteral(term.value)}"^^${formatIri(term.datatype)}`;
    default: {
      const _exhaustive: never = term;
      return _exhaustive;
    }
  }
}

export function compactIri(iri: string): string | undefined {
  for (const [prefix, namespace] of Object.entries(PREFIXES)) {
    if (iri.startsWith(namespace)) {
      return `${prefix}:${iri.slice(namespace.length)}`;
    }
  }
  return undefined;
}

export function formatTurtleIri(iri: string): string {
  return compactIri(iri) ?? formatIri(iri);
}

export function formatTurtleTerm(term: RdfTerm): string {
  switch (term.termType) {
    case 'NamedNode':
      return formatTurtleIri(term.value);
    case 'Literal': {
      const compactType = compactIri(term.datatype);
      return `"${escapeLiteral(term.value)}"^^${compactType ?? formatIri(term.datatype)}`;
    }
    default: {
      const _exhaustive: never = term;
      return _exhaustive;
    }
  }
}

export function unescapeLiteral(value: string): string {
  return value
    .replaceAll('\\n', '\n')
    .replaceAll('\\r', '\r')
    .replaceAll('\\t', '\t')
    .replaceAll('\\"', '"')
    .replaceAll('\\\\', '\\');
}
