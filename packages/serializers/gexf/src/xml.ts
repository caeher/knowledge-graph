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

const PREDEFINED = new Map([
  ['lt', '<'],
  ['gt', '>'],
  ['amp', '&'],
  ['apos', "'"],
  ['quot', '"'],
]);

/** Tabuladores y saltos van como referencia: un lector XML los normaliza. */
export function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
    .replaceAll('\t', '&#9;')
    .replaceAll('\n', '&#10;')
    .replaceAll('\r', '&#13;');
}

// XML 1.0 no admite estos caracteres ni siquiera como referencia numérica.
const ILLEGAL_XML =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\p{Surrogate}]/gu;

export function replaceIllegalCharacters(xml: string): string {
  return xml.replace(ILLEGAL_XML, '\ufffd');
}

export function localName(name: string): string {
  return name.slice(name.lastIndexOf(':') + 1);
}

export function decodeEntities(value: string): string {
  return value.replace(
    /&(?:#x([\da-fA-F]+)|#(\d+)|([a-zA-Z][a-zA-Z0-9]*));/g,
    (matched, hex?: string, decimal?: string, name?: string) => {
      if (name !== undefined) {
        return PREDEFINED.get(name) ?? matched;
      }
      const code =
        hex === undefined ? Number(decimal) : Number.parseInt(hex, 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : matched;
    },
  );
}

const MAX_DEPTH = 256;
const ATTRIBUTE = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const OPEN_TAG =
  /<([^\s/>!?=<]+)((?:\s+[^\s=/><]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y;
const CLOSE_TAG = /<\/([^\s>]+)\s*>/y;

function parseAttributes(raw: string): { [name: string]: string } {
  return Object.fromEntries(
    [...raw.matchAll(ATTRIBUTE)].map((match) => [
      match[1]!,
      decodeEntities((match[2] ?? match[3] ?? '').replace(/[\t\n]/g, ' ')),
    ]),
  );
}

/**
 * Lee XML sin DTD: nunca resuelve entidades propias ni externas. La profundidad
 * está acotada para que un documento hostil no agote la pila.
 */
export function parseXml(source: string): XmlElement {
  const xml = source.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const stack: { name: string; children: (XmlElement | string)[] }[] = [];
  let root: XmlElement | undefined;
  let index = 0;

  const sectionEnd = (marker: string, from: number): number => {
    const end = xml.indexOf(marker, from);
    if (end === -1) {
      throw new XmlSerializationError(`XML section is missing "${marker}".`);
    }
    return end;
  };
  const addText = (text: string): void => {
    const parent = stack.at(-1);
    if (parent !== undefined) {
      parent.children.push(text);
    } else if (text.trim().length > 0) {
      throw new XmlSerializationError('Unexpected text outside the XML root.');
    }
  };

  while (index < xml.length) {
    if (xml[index] !== '<') {
      const next = xml.indexOf('<', index);
      const end = next === -1 ? xml.length : next;
      addText(decodeEntities(xml.slice(index, end)));
      index = end;
    } else if (xml.startsWith('<!--', index)) {
      index = sectionEnd('-->', index + 4) + 3;
    } else if (xml.startsWith('<![CDATA[', index)) {
      const end = sectionEnd(']]>', index + 9);
      addText(xml.slice(index + 9, end));
      index = end + 3;
    } else if (xml.startsWith('<?', index)) {
      index = sectionEnd('?>', index + 2) + 2;
    } else if (xml.startsWith('<!', index)) {
      throw new UnsafeXmlError(
        'XML DTDs, entities and external expansions are not allowed.',
      );
    } else if (xml.startsWith('</', index)) {
      CLOSE_TAG.lastIndex = index;
      const name = CLOSE_TAG.exec(xml)?.[1];
      const open = stack.pop();
      if (name === undefined || open?.name !== name) {
        throw new XmlSerializationError(
          `Unexpected closing tag while reading <${open?.name ?? ''}>.`,
        );
      }
      index = CLOSE_TAG.lastIndex;
    } else {
      OPEN_TAG.lastIndex = index;
      const match = OPEN_TAG.exec(xml);
      if (match === null) {
        throw new XmlSerializationError(
          `Malformed XML tag at offset ${String(index)}.`,
        );
      }
      const element = {
        name: match[1]!,
        attributes: parseAttributes(match[2]!),
        children: [],
      };
      const parent = stack.at(-1);
      if (parent !== undefined) {
        parent.children.push(element);
      } else if (root === undefined) {
        root = element;
      } else {
        throw new XmlSerializationError('XML has more than one root element.');
      }
      if (match[3] === '') {
        stack.push(element);
        if (stack.length > MAX_DEPTH) {
          throw new UnsafeXmlError('XML elements are nested too deeply.');
        }
      }
      index = OPEN_TAG.lastIndex;
    }
  }
  const unclosed = stack.at(-1);
  if (unclosed !== undefined) {
    throw new XmlSerializationError(
      `Missing closing tag for <${unclosed.name}>.`,
    );
  }
  if (root === undefined) {
    throw new XmlSerializationError('XML document is empty.');
  }
  return root;
}

export function childElements(
  element: XmlElement,
  name?: string,
): XmlElement[] {
  return element.children.filter(
    (child): child is XmlElement =>
      typeof child !== 'string' &&
      (name === undefined || localName(child.name) === name),
  );
}

export function textContent(element: XmlElement): string {
  return element.children
    .map((child) => (typeof child === 'string' ? child : textContent(child)))
    .join('');
}

export function attribute(
  element: XmlElement,
  name: string,
): string | undefined {
  return (
    element.attributes[name] ??
    Object.entries(element.attributes).find(
      ([key]) => localName(key) === name,
    )?.[1]
  );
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
