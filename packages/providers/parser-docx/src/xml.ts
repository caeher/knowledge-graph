import { XMLParser } from 'fast-xml-parser';

import { throwDocxParseError } from './docx-errors.js';

/** Elemento XML que conserva el orden de sus hijos y los espacios del texto. */
export interface XmlElement {
  readonly name: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly children: readonly (XmlElement | string)[];
}

const ATTRIBUTES = ':@';
const TEXT = '#text';

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: '',
  removeNSPrefix: true,
  trimValues: false,
  parseTagValue: false,
  parseAttributeValue: false,
  // También decodifica referencias numéricas como `&#233;`.
  htmlEntities: true,
});

type RawNode = Readonly<Record<string, unknown>>;

function convert(nodes: readonly RawNode[]): (XmlElement | string)[] {
  return nodes.flatMap((node): (XmlElement | string)[] => {
    if (TEXT in node) {
      return [String(node[TEXT])];
    }
    const name = Object.keys(node).find((key) => key !== ATTRIBUTES);
    return name === undefined || name.startsWith('?')
      ? []
      : [
          {
            name,
            attributes: (node[ATTRIBUTES] ?? {}) as Record<string, string>,
            children: convert(node[name] as readonly RawNode[]),
          },
        ];
  });
}

/** Devuelve un elemento raíz ficticio que contiene el documento. */
export function parseXml(xml: string, part: string): XmlElement {
  // OOXML prohíbe las DTD, que permitirían expandir entidades sin límite.
  if (/<!DOCTYPE/i.test(xml)) {
    throwDocxParseError('corrupt', `DOCX part ${part} contains a DTD.`);
  }
  try {
    return {
      name: '',
      attributes: {},
      children: convert(parser.parse(xml) as readonly RawNode[]),
    };
  } catch {
    throwDocxParseError('corrupt', `DOCX part ${part} is not valid XML.`);
  }
}

export function childElements(
  element: XmlElement | undefined,
  name?: string,
): XmlElement[] {
  return (element?.children ?? []).filter(
    (child): child is XmlElement =>
      typeof child !== 'string' && (name === undefined || child.name === name),
  );
}

/** Primer elemento al final de una ruta de nombres. */
export function find(
  element: XmlElement | undefined,
  ...path: readonly string[]
): XmlElement | undefined {
  return path.reduce<XmlElement | undefined>(
    (current, name) => childElements(current, name)[0],
    element,
  );
}

export function textOf(element: XmlElement | undefined): string {
  return (element?.children ?? [])
    .map((child) => (typeof child === 'string' ? child : textOf(child)))
    .join('');
}
