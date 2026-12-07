import { RdfSerializationError } from './errors.js';
import { formatIri, formatTerm, unescapeLiteral } from './encode.js';
import { literal, namedNode, type RdfQuad, type RdfTerm } from './terms.js';
import { DEFAULT_GRAPH_IRI, XSD_STRING } from './vocab.js';

export function quadsToNQuads(quads: readonly RdfQuad[]): string {
  return `${quads
    .map(
      (item) =>
        `${formatIri(item.subject)} ${formatIri(item.predicate)} ${formatTerm(item.object)} ${formatIri(item.graph)} .`,
    )
    .join('\n')}\n`;
}

function decodeIri(token: string): string {
  if (token.startsWith('<') && token.endsWith('>')) {
    return token.slice(1, -1);
  }
  throw new RdfSerializationError(`Expected IRI, received ${token}.`);
}

function parseLiteral(token: string): RdfTerm {
  const match = token.match(/^"(.*)"(?:\^\^<([^>]+)>)?$/s);
  if (match === null || match[1] === undefined) {
    throw new RdfSerializationError(`Invalid N-Quads literal: ${token}`);
  }
  return literal(unescapeLiteral(match[1]), match[2] ?? XSD_STRING);
}

function tokenizeLine(line: string): string[] {
  const tokens: string[] = [];
  let index = 0;
  while (index < line.length) {
    const char = line[index];
    if (char === undefined) {
      break;
    }
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (char === '<') {
      const end = line.indexOf('>', index);
      tokens.push(line.slice(index, end + 1));
      index = end + 1;
      continue;
    }
    if (char === '"') {
      let cursor = index + 1;
      let escaped = false;
      while (cursor < line.length) {
        const current = line[cursor];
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
      let end = cursor + 1;
      if (line.startsWith('^^<', end)) {
        const close = line.indexOf('>', end);
        end = close + 1;
      }
      tokens.push(line.slice(index, end));
      index = end;
      continue;
    }
    const rest = line.slice(index).match(/^[^\s]+/);
    const token = rest?.[0];
    if (token === undefined) {
      break;
    }
    tokens.push(token);
    index += token.length;
  }
  return tokens;
}

export function nquadsToQuads(text: string): RdfQuad[] {
  const quads: RdfQuad[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith('#')) {
      continue;
    }
    const tokens = tokenizeLine(line);
    if (tokens[tokens.length - 1] !== '.') {
      throw new RdfSerializationError(
        `N-Quads line must end with ".": ${line}`,
      );
    }
    const terms = tokens.slice(0, -1);
    if (terms.length !== 4) {
      throw new RdfSerializationError(`N-Quads requires four terms: ${line}`);
    }
    const subject = terms[0];
    const predicate = terms[1];
    const object = terms[2];
    const graph = terms[3];
    if (
      subject === undefined ||
      predicate === undefined ||
      object === undefined ||
      graph === undefined
    ) {
      throw new RdfSerializationError(`N-Quads requires four terms: ${line}`);
    }
    quads.push({
      subject: decodeIri(subject),
      predicate: decodeIri(predicate),
      object: object.startsWith('"')
        ? parseLiteral(object)
        : namedNode(decodeIri(object)),
      graph: graph === undefined ? DEFAULT_GRAPH_IRI : decodeIri(graph),
    });
  }
  return quads;
}
