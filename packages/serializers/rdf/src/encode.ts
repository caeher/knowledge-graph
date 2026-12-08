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
  return `<${iri.replaceAll(/[\s<>"{}|^`\\]/g, (char) => encodeURIComponent(char))}>`;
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
    const local = iri.slice(namespace.length);
    // Otros nombres necesitarían escapes: se escriben como IRI completa.
    if (iri.startsWith(namespace) && /^[A-Za-z][\w-]*$/.test(local)) {
      return `${prefix}:${local}`;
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

const ESCAPES = new Map([
  ['t', '\t'],
  ['b', '\b'],
  ['n', '\n'],
  ['r', '\r'],
  ['f', '\f'],
]);

/** En una sola pasada: `\\n` es una barra y una ene, no un salto de línea. */
export function unescapeText(value: string): string {
  return value.replace(
    /\\(?:u([\da-fA-F]{4})|U([\da-fA-F]{8})|([^]))/g,
    (_match, short?: string, long?: string, char?: string) => {
      const code = short ?? long;
      return code === undefined
        ? (ESCAPES.get(char!) ?? char!)
        : String.fromCodePoint(Number.parseInt(code, 16));
    },
  );
}
