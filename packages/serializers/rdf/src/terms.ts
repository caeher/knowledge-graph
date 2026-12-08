import { XSD_BOOLEAN, XSD_DOUBLE, XSD_INTEGER, XSD_STRING } from './vocab.js';

export type RdfNamedNode = {
  readonly termType: 'NamedNode';
  readonly value: string;
};

export type RdfLiteral = {
  readonly termType: 'Literal';
  readonly value: string;
  readonly datatype: string;
};

export type RdfTerm = RdfNamedNode | RdfLiteral;

export interface RdfQuad {
  readonly subject: string;
  readonly predicate: string;
  readonly object: RdfTerm;
  readonly graph: string;
}

export function namedNode(value: string): RdfNamedNode {
  return { termType: 'NamedNode', value };
}

export function literal(
  value: string,
  datatype: string = XSD_STRING,
): RdfLiteral {
  return { termType: 'Literal', value, datatype };
}

export function numberLiteral(value: number): RdfLiteral {
  if (Number.isSafeInteger(value)) {
    return literal(String(value), XSD_INTEGER);
  }
  return literal(String(value), XSD_DOUBLE);
}

export function booleanLiteral(value: boolean): RdfLiteral {
  return literal(value ? 'true' : 'false', XSD_BOOLEAN);
}

export function quad(
  subject: string,
  predicate: string,
  object: RdfTerm,
  graph: string,
): RdfQuad {
  return { subject, predicate, object, graph };
}
