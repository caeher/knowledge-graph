export class UnsafeXmlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeXmlError';
  }
}

export class XmlSerializationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'XmlSerializationError';
  }
}

export interface XmlElement {
  readonly name: string;
  readonly attributes: { readonly [name: string]: string };
  readonly children: readonly (XmlElement | string)[];
}

const PREDEFINED: { readonly [name: string]: string } = {
  lt: '<',
  gt: '>',
  amp: '&',
  apos: "'",
  quot: '"',
};

export function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function localName(name: string): string {
  const colon = name.lastIndexOf(':');
  return colon === -1 ? name : name.slice(colon + 1);
}

export function decodeEntities(value: string): string {
  return value.replace(
    /&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/g,
    (matched, body: string) => {
      if (body.startsWith('#x') || body.startsWith('#X')) {
        const code = Number.parseInt(body.slice(2), 16);
        if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) {
          return matched;
        }
        return String.fromCodePoint(code);
      }
      if (body.startsWith('#')) {
        const code = Number.parseInt(body.slice(1), 10);
        if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) {
          return matched;
        }
        return String.fromCodePoint(code);
      }
      return PREDEFINED[body] ?? matched;
    },
  );
}

function assertSafeXml(xml: string): void {
  if (
    /<!DOCTYPE/i.test(xml) ||
    /<!ENTITY/i.test(xml) ||
    /<!ELEMENT/i.test(xml) ||
    /<!ATTLIST/i.test(xml) ||
    /[\s<]ENTITY[\s:]/i.test(xml)
  ) {
    throw new UnsafeXmlError(
      'XML DTDs, entities and external expansions are not allowed.',
    );
  }
}

function parseAttributes(raw: string): { [name: string]: string } {
  const attributes: { [name: string]: string } = {};
  const pattern = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match = pattern.exec(raw);
  while (match !== null) {
    const name = match[1];
    const value = match[2] ?? match[3] ?? '';
    if (name !== undefined) {
      attributes[name] = decodeEntities(value);
    }
    match = pattern.exec(raw);
  }
  return attributes;
}

interface Parser {
  xml: string;
  index: number;
}

function skipWhitespace(parser: Parser): void {
  while (parser.index < parser.xml.length) {
    const char = parser.xml[parser.index];
    if (char === ' ' || char === '\n' || char === '\r' || char === '\t') {
      parser.index += 1;
      continue;
    }
    break;
  }
}

function parseElement(parser: Parser): XmlElement {
  if (parser.xml[parser.index] !== '<') {
    throw new XmlSerializationError('Expected XML tag.');
  }
  parser.index += 1;
  if (
    parser.xml.startsWith('!', parser.index) ||
    parser.xml.startsWith('?', parser.index)
  ) {
    throw new UnsafeXmlError(
      'XML declarations besides a simple document are not expanded.',
    );
  }
  const nameStart = parser.index;
  while (parser.index < parser.xml.length) {
    const char = parser.xml[parser.index];
    if (
      char === ' ' ||
      char === '\n' ||
      char === '\r' ||
      char === '\t' ||
      char === '/' ||
      char === '>'
    ) {
      break;
    }
    parser.index += 1;
  }
  const name = parser.xml.slice(nameStart, parser.index);
  if (name.length === 0) {
    throw new XmlSerializationError('XML tag is missing a name.');
  }
  const attrStart = parser.index;
  while (parser.index < parser.xml.length) {
    const char = parser.xml[parser.index];
    if (
      char === '>' ||
      (char === '/' && parser.xml[parser.index + 1] === '>')
    ) {
      break;
    }
    parser.index += 1;
  }
  const attributes = parseAttributes(parser.xml.slice(attrStart, parser.index));
  if (parser.xml.startsWith('/>', parser.index)) {
    parser.index += 2;
    return { name, attributes, children: [] };
  }
  if (parser.xml[parser.index] !== '>') {
    throw new XmlSerializationError(`Unterminated tag <${name}>.`);
  }
  parser.index += 1;
  const children: (XmlElement | string)[] = [];
  const closing = `</${name}>`;
  while (parser.index < parser.xml.length) {
    if (parser.xml.startsWith(closing, parser.index)) {
      parser.index += closing.length;
      return { name, attributes, children };
    }
    if (parser.xml.startsWith('</', parser.index)) {
      throw new XmlSerializationError(
        `Unexpected closing tag while reading <${name}>.`,
      );
    }
    if (parser.xml.startsWith('<!--', parser.index)) {
      const end = parser.xml.indexOf('-->', parser.index);
      if (end === -1) {
        throw new XmlSerializationError('Unterminated XML comment.');
      }
      parser.index = end + 3;
      continue;
    }
    if (parser.xml[parser.index] === '<') {
      children.push(parseElement(parser));
      continue;
    }
    const nextTag = parser.xml.indexOf('<', parser.index);
    const end = nextTag === -1 ? parser.xml.length : nextTag;
    const text = decodeEntities(parser.xml.slice(parser.index, end));
    if (text.length > 0) {
      children.push(text);
    }
    parser.index = end;
  }
  throw new XmlSerializationError(`Missing closing tag for <${name}>.`);
}

export function parseXml(xml: string): XmlElement {
  assertSafeXml(xml);
  const parser: Parser = { xml, index: 0 };
  skipWhitespace(parser);
  if (parser.xml.startsWith('<?xml', parser.index)) {
    const end = parser.xml.indexOf('?>', parser.index);
    if (end === -1) {
      throw new XmlSerializationError('Unterminated XML declaration.');
    }
    parser.index = end + 2;
    skipWhitespace(parser);
  }
  while (parser.xml.startsWith('<!--', parser.index)) {
    const end = parser.xml.indexOf('-->', parser.index);
    if (end === -1) {
      throw new XmlSerializationError('Unterminated XML comment.');
    }
    parser.index = end + 3;
    skipWhitespace(parser);
  }
  const root = parseElement(parser);
  return root;
}

export function childElements(
  element: XmlElement,
  name?: string,
): XmlElement[] {
  const matches: XmlElement[] = [];
  for (const child of element.children) {
    if (typeof child === 'string') {
      continue;
    }
    if (name === undefined || localName(child.name) === name) {
      matches.push(child);
    }
  }
  return matches;
}

export function textContent(element: XmlElement): string {
  return element.children
    .map((child) => (typeof child === 'string' ? child : textContent(child)))
    .join('')
    .trim();
}

export function attribute(
  element: XmlElement,
  name: string,
): string | undefined {
  const direct = element.attributes[name];
  if (direct !== undefined) {
    return direct;
  }
  for (const [key, value] of Object.entries(element.attributes)) {
    if (localName(key) === name) {
      return value;
    }
  }
  return undefined;
}

export function findElement(
  element: XmlElement,
  name: string,
): XmlElement | undefined {
  if (localName(element.name) === name) {
    return element;
  }
  for (const child of childElements(element)) {
    const found = findElement(child, name);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}
