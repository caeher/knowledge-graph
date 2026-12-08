import type { ParsedHeadingBlock } from '@caeher/knowledge-graph-contracts';

import { childElements, find, parseXml, type XmlElement } from './xml.js';

export interface ListLevel {
  readonly listId: string;
  readonly level: number;
  readonly ordered: boolean;
}

const MAX_STYLE_DEPTH = 20;

/** Resuelve el nivel de encabezado y de lista de cada párrafo, también por su estilo. */
export class ParagraphStyles {
  readonly #styles: ReadonlyMap<string, XmlElement>;
  /** Formato numérico por lista y nivel. */
  readonly #formats = new Map<string, Map<string, string>>();

  constructor(stylesXml: string | undefined, numberingXml: string | undefined) {
    const styles =
      stylesXml === undefined
        ? undefined
        : find(parseXml(stylesXml, 'word/styles.xml'), 'styles');
    this.#styles = new Map(
      childElements(styles, 'style').map((style) => [
        style.attributes['styleId'] ?? '',
        style,
      ]),
    );
    if (numberingXml !== undefined) {
      this.#readNumbering(numberingXml);
    }
  }

  headingDepth(paragraph: XmlElement): ParsedHeadingBlock['depth'] | undefined {
    const properties = find(paragraph, 'pPr');
    const direct = outlineDepth(properties);
    if (direct !== undefined) {
      return toDepth(direct);
    }
    const styleId = find(properties, 'pStyle')?.attributes['val'];
    for (const style of this.#styleChain(styleId)) {
      const depth = outlineDepth(find(style, 'pPr'));
      if (depth !== undefined) {
        return toDepth(depth);
      }
      // El nombre interno no depende del idioma de Word, a diferencia del id.
      const name = find(style, 'name')?.attributes['val'] ?? '';
      const match = /^heading ([1-9])$/i.exec(name);
      if (match !== null) {
        return toDepth(Number(match[1]));
      }
    }
    const match = /^Heading([1-9])$/i.exec(styleId ?? '');
    return match === null ? undefined : toDepth(Number(match[1]));
  }

  listLevel(paragraph: XmlElement): ListLevel | undefined {
    const properties = find(paragraph, 'pPr');
    const styleId = find(properties, 'pStyle')?.attributes['val'];
    const candidates = [
      find(properties, 'numPr'),
      ...this.#styleChain(styleId).map((style) => find(style, 'pPr', 'numPr')),
    ].filter((item) => item !== undefined);
    const listId = candidates
      .map((item) => find(item, 'numId')?.attributes['val'])
      .find((value) => value !== undefined);
    // `0` quita la numeración heredada del estilo.
    if (listId === undefined || listId === '0') {
      return undefined;
    }
    const level =
      candidates
        .map((item) => find(item, 'ilvl')?.attributes['val'])
        .find((value) => value !== undefined) ?? '0';
    const format = this.#formats.get(listId)?.get(level) ?? 'bullet';
    return {
      listId,
      level: Number(level) || 0,
      ordered: format !== 'bullet' && format !== 'none',
    };
  }

  #styleChain(styleId: string | undefined): XmlElement[] {
    const chain: XmlElement[] = [];
    let style = this.#styles.get(styleId ?? '');
    while (style !== undefined && chain.length < MAX_STYLE_DEPTH) {
      chain.push(style);
      style = this.#styles.get(find(style, 'basedOn')?.attributes['val'] ?? '');
    }
    return chain;
  }

  #readNumbering(numberingXml: string): void {
    const root = find(
      parseXml(numberingXml, 'word/numbering.xml'),
      'numbering',
    );
    const levelsOf = (parent: XmlElement) =>
      childElements(parent, 'lvl').map(
        (level) =>
          [
            level.attributes['ilvl'] ?? '0',
            find(level, 'numFmt')?.attributes['val'] ?? 'decimal',
          ] as const,
      );
    const abstracts = new Map(
      childElements(root, 'abstractNum').map((item) => [
        item.attributes['abstractNumId'],
        levelsOf(item),
      ]),
    );
    for (const item of childElements(root, 'num')) {
      const base = abstracts.get(
        find(item, 'abstractNumId')?.attributes['val'],
      );
      const overrides = childElements(item, 'lvlOverride').flatMap(levelsOf);
      this.#formats.set(
        item.attributes['numId'] ?? '',
        new Map([...(base ?? []), ...overrides]),
      );
    }
  }
}

/** Nivel de esquema desde 1; 9 en el XML significa texto normal. */
function outlineDepth(properties: XmlElement | undefined): number | undefined {
  const value = find(properties, 'outlineLvl')?.attributes['val'];
  const level = value === undefined ? Number.NaN : Number(value);
  return level >= 0 && level <= 9 ? level + 1 : undefined;
}

function toDepth(level: number): ParsedHeadingBlock['depth'] | undefined {
  return level > 9
    ? undefined
    : (Math.min(level, 6) as ParsedHeadingBlock['depth']);
}
