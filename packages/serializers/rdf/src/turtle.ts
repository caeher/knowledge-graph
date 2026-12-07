import { RdfSerializationError } from './errors.js';
import {
  formatIri,
  formatTurtleIri,
  formatTurtleTerm,
  unescapeLiteral,
} from './encode.js';
import { literal, namedNode, type RdfQuad, type RdfTerm } from './terms.js';
import { PREFIXES, XSD_STRING } from './vocab.js';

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

function decodeIri(
  token: string,
  prefixes: Readonly<Record<string, string>>,
): string {
  if (token.startsWith('<') && token.endsWith('>')) {
    return token.slice(1, -1);
  }
  const colon = token.indexOf(':');
  if (colon > 0) {
    const prefix = token.slice(0, colon);
    const local = token.slice(colon + 1);
    const namespace = prefixes[prefix];
    if (namespace !== undefined) {
      return `${namespace}${local}`;
    }
  }
  throw new RdfSerializationError(`Cannot expand Turtle IRI token: ${token}`);
}

function tokenizeTurtle(text: string): string[] {
  const tokens: string[] = [];
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === undefined) {
      break;
    }
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (char === '#') {
      const newline = text.indexOf('\n', index);
      index = newline === -1 ? text.length : newline + 1;
      continue;
    }
    if (char === '<') {
      const end = text.indexOf('>', index);
      if (end === -1) {
        throw new RdfSerializationError('Unterminated IRI in Turtle.');
      }
      tokens.push(text.slice(index, end + 1));
      index = end + 1;
      continue;
    }
    if (char === '"') {
      let cursor = index + 1;
      let escaped = false;
      while (cursor < text.length) {
        const current = text[cursor];
        if (current === undefined) {
          break;
        }
        if (escaped) {
          escaped = false;
          cursor += 1;
          continue;
        }
        if (current === '\\') {
          escaped = true;
          cursor += 1;
          continue;
        }
        if (current === '"') {
          break;
        }
        cursor += 1;
      }
      let token = text.slice(index, cursor + 1);
      index = cursor + 1;
      if (text.startsWith('^^', index)) {
        index += 2;
        if (text[index] === '<') {
          const end = text.indexOf('>', index);
          token += text.slice(cursor + 1, end + 1);
          index = end + 1;
        } else {
          const rest = text.slice(index).match(/^[^\s]+/);
          token += `^^${rest?.[0] ?? ''}`;
          index += rest?.[0]?.length ?? 0;
        }
      }
      tokens.push(token);
      continue;
    }
    const rest = text.slice(index).match(/^[^\s]+/);
    const token = rest?.[0];
    if (token === undefined) {
      break;
    }
    tokens.push(token);
    index += token.length;
  }
  return tokens;
}

function parseLiteral(
  token: string,
  prefixes: Readonly<Record<string, string>>,
): RdfTerm {
  const match = token.match(/^"(.*)"(?:\^\^(.+))?$/s);
  if (match === null || match[1] === undefined) {
    throw new RdfSerializationError(`Invalid Turtle literal: ${token}`);
  }
  const datatypeToken = match[2];
  return literal(
    unescapeLiteral(match[1]),
    datatypeToken === undefined
      ? XSD_STRING
      : decodeIri(datatypeToken, prefixes),
  );
}

export function turtleToQuads(text: string, defaultGraph: string): RdfQuad[] {
  const tokens = tokenizeTurtle(text);
  const prefixes: Record<string, string> = { ...PREFIXES };
  const quads: RdfQuad[] = [];
  let index = 0;
  while (index < tokens.length) {
    const token = tokens[index];
    if (token === undefined) {
      break;
    }
    if (token === '@prefix') {
      const prefixToken = tokens[index + 1];
      const iriToken = tokens[index + 2];
      const dot = tokens[index + 3];
      if (prefixToken === undefined || iriToken === undefined || dot !== '.') {
        throw new RdfSerializationError('Invalid @prefix directive.');
      }
      prefixes[prefixToken.replace(/:$/, '')] = decodeIri(iriToken, prefixes);
      index += 4;
      continue;
    }
    const predicate = tokens[index + 1];
    const object = tokens[index + 2];
    const dot = tokens[index + 3];
    if (predicate === undefined || object === undefined || dot !== '.') {
      throw new RdfSerializationError(
        'Expected Turtle triple terminated by ".".',
      );
    }
    const objectTerm = object.startsWith('"')
      ? parseLiteral(object, prefixes)
      : namedNode(decodeIri(object, prefixes));
    quads.push({
      subject: decodeIri(token, prefixes),
      predicate: decodeIri(predicate, prefixes),
      object: objectTerm,
      graph: defaultGraph,
    });
    index += 4;
  }
  return quads;
}
