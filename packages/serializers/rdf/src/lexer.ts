import { unescapeText } from './encode.js';
import { RdfSerializationError } from './errors.js';

/** Piezas comunes a Turtle y N-Quads. */
export type RdfToken =
  | { readonly kind: 'iri'; readonly value: string }
  | {
      readonly kind: 'prefixed';
      readonly prefix: string;
      readonly local: string;
    }
  | { readonly kind: 'blank'; readonly value: string }
  | { readonly kind: 'string'; readonly value: string }
  | { readonly kind: 'number'; readonly value: string }
  /** Palabras (`a`, `true`, `PREFIX`), directivas e idiomas (`@prefix`, `@es`). */
  | { readonly kind: 'word'; readonly value: string }
  | { readonly kind: 'symbol'; readonly value: string };

const SKIP = /(?:\s+|#[^\n\r]*)+/y;
const IRI = /<([^<>"{}|^`\s]*)>/y;
const LONG_STRING =
  /"""([^"\\]*(?:(?:\\[^]|"{1,2}(?!"))[^"\\]*)*)"""|'''([^'\\]*(?:(?:\\[^]|'{1,2}(?!'))[^'\\]*)*)'''/y;
const SHORT_STRING =
  /"([^"\\\n\r]*(?:\\.[^"\\\n\r]*)*)"|'([^'\\\n\r]*(?:\\.[^'\\\n\r]*)*)'/y;
const BLANK = /_:[\p{L}\p{N}_](?:[\p{L}\p{N}_.-]*[\p{L}\p{N}_-])?/uy;
const PREFIXED =
  /((?:\p{L}(?:[\p{L}\p{N}_.-]*[\p{L}\p{N}_-])?)?):((?:(?:[\p{L}\p{N}_:%-]|\\[^\s\p{L}\p{N}]|\.(?=[\p{L}\p{N}_:%.\\-]))*))/uy;
const NUMBER = /[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/y;
const WORD = /@?[A-Za-z]+(?:-[A-Za-z0-9]+)*/y;
const SYMBOL = /\^\^|[.;,[\]()]/y;

export function tokenize(text: string): RdfToken[] {
  const tokens: RdfToken[] = [];
  let index = text.startsWith('\ufeff') ? 1 : 0;
  const match = (pattern: RegExp): RegExpExecArray | null => {
    pattern.lastIndex = index;
    const found = pattern.exec(text);
    if (found !== null) {
      index = pattern.lastIndex;
    }
    return found;
  };
  const next = (): RdfToken | undefined => {
    let found = match(IRI);
    if (found !== null) {
      return { kind: 'iri', value: unescapeText(found[1]!) };
    }
    found = match(LONG_STRING) ?? match(SHORT_STRING);
    if (found !== null) {
      return {
        kind: 'string',
        value: unescapeText(found[1] ?? found[2] ?? ''),
      };
    }
    found = match(BLANK);
    if (found !== null) {
      return { kind: 'blank', value: found[0] };
    }
    found = match(PREFIXED);
    if (found !== null) {
      return {
        kind: 'prefixed',
        prefix: found[1]!,
        local: found[2]!.replace(/\\(.)/g, '$1'),
      };
    }
    found = match(NUMBER);
    if (found !== null) {
      return { kind: 'number', value: found[0] };
    }
    found = match(WORD);
    if (found !== null) {
      return { kind: 'word', value: found[0] };
    }
    found = match(SYMBOL);
    return found === null ? undefined : { kind: 'symbol', value: found[0] };
  };

  match(SKIP);
  while (index < text.length) {
    const token = next();
    if (token === undefined) {
      const excerpt = text.slice(index, index + 30);
      throw new RdfSerializationError(`Unexpected RDF syntax near: ${excerpt}`);
    }
    tokens.push(token);
    match(SKIP);
  }
  return tokens;
}
