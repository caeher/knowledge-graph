import {
  spanOf,
  type ExtractedDocumentBuilder,
  type ExtractedRun,
  type ParsedBlock,
  type ParsedListBlock,
  type ParsedListItemBlock,
  type ParsedParagraphBlock,
  type ParsedTableCellBlock,
  type ParsedTableRowBlock,
} from '@caeher/knowledge-graph-contracts';

import type { ListLevel, ParagraphStyles } from './paragraph-styles.js';
import type { DocumentRelationshipMap } from './parse-document-rels.js';
import { childElements, textOf, type XmlElement } from './xml.js';

/** Contenido que no se ve: revisiones eliminadas y versiones alternativas. */
const IGNORED = new Set([
  'del',
  'moveFrom',
  'Fallback',
  'pPr',
  'rPr',
  'tblPr',
  'tblGrid',
  'trPr',
  'tcPr',
  'sdtPr',
  'sdtEndPr',
]);

interface ListEntry extends ListLevel {
  readonly paragraph: ParsedParagraphBlock;
}

interface MutableLink {
  readonly start: number;
  end: number;
  readonly target: string;
}

/** Texto de un párrafo en el orden del documento, con sus enlaces. */
class ParagraphReader {
  text = '';
  readonly links: MutableLink[] = [];
  /** Cuadros de texto anclados al párrafo, que contienen sus propios bloques. */
  readonly textBoxes: XmlElement[] = [];
  readonly #fields: { instruction: string; start: number | undefined }[] = [];

  constructor(private readonly relationships: DocumentRelationshipMap) {}

  read(element: XmlElement): this {
    for (const child of childElements(element)) {
      this.#readChild(child);
    }
    return this;
  }

  #readChild(child: XmlElement): void {
    if (IGNORED.has(child.name)) {
      return;
    }
    switch (child.name) {
      case 't':
        this.text += textOf(child);
        return;
      case 'tab':
      case 'ptab':
        this.text += '\t';
        return;
      case 'br':
      case 'cr':
        this.text += '\n';
        return;
      case 'noBreakHyphen':
        this.text += '-';
        return;
      case 'txbxContent':
        this.textBoxes.push(child);
        return;
      case 'hyperlink': {
        const { id, anchor } = child.attributes;
        const external =
          id === undefined ? undefined : this.relationships.get(id);
        const fragment = anchor === undefined ? '' : `#${anchor}`;
        this.#readLinked(child, (external ?? '') + fragment);
        return;
      }
      case 'fldSimple':
        this.#readLinked(
          child,
          hyperlinkTarget(child.attributes['instr'] ?? ''),
        );
        return;
      case 'fldChar':
        this.#readFieldMark(child.attributes['fldCharType']);
        return;
      case 'instrText': {
        const field = this.#fields.at(-1);
        if (field !== undefined) {
          field.instruction += textOf(child);
        }
        return;
      }
      default:
        this.read(child);
    }
  }

  #readLinked(element: XmlElement, target: string): void {
    const start = this.text.length;
    this.read(element);
    this.#addLink(start, target);
  }

  /** Campo complejo: instrucción entre `begin` y `separate`; resultado hasta `end`. */
  #readFieldMark(type: string | undefined): void {
    if (type === 'begin') {
      this.#fields.push({ instruction: '', start: undefined });
    } else if (type === 'separate') {
      const field = this.#fields.at(-1);
      if (field !== undefined) {
        field.start = this.text.length;
      }
    } else if (type === 'end') {
      const field = this.#fields.pop();
      if (field?.start !== undefined) {
        this.#addLink(field.start, hyperlinkTarget(field.instruction));
      }
    }
  }

  #addLink(start: number, target: string): void {
    if (target !== '' && this.text.length > start) {
      this.links.push({ start, end: this.text.length, target });
    }
  }
}

function hyperlinkTarget(instruction: string): string {
  const match =
    /^\s*HYPERLINK\s+(\\l\s+)?"([^"]*)"(?:\s+\\l\s+"([^"]*)")?/i.exec(
      instruction,
    );
  if (match === null) {
    return '';
  }
  const [, local, target = '', fragment] = match;
  return local === undefined
    ? target + (fragment === undefined ? '' : `#${fragment}`)
    : `#${target}`;
}

export class OoxmlConverter {
  constructor(
    private readonly builder: ExtractedDocumentBuilder,
    private readonly styles: ParagraphStyles,
    private readonly relationships: DocumentRelationshipMap,
  ) {}

  /** Convierte párrafos y tablas en el orden en que aparecen. */
  convert(container: XmlElement): ParsedBlock[] {
    const blocks: ParsedBlock[] = [];
    let pendingList: ListEntry[] = [];
    const flushList = () => {
      blocks.push(...this.#buildLists(pendingList));
      pendingList = [];
    };

    for (const element of flattenContainers(container)) {
      if (element.name === 'tbl') {
        flushList();
        this.builder.separate('\n\n');
        blocks.push(...this.#convertTable(element));
        this.builder.separate('\n\n');
        continue;
      }
      const paragraph = new ParagraphReader(this.relationships).read(element);
      const depth = this.styles.headingDepth(element);
      const list =
        depth === undefined ? this.styles.listLevel(element) : undefined;
      if (list === undefined) {
        if (paragraph.text.trim() !== '') {
          flushList();
        }
        this.builder.separate('\n\n');
      } else {
        this.builder.separate(pendingList.length === 0 ? '\n\n' : '\n');
      }
      const block =
        depth === undefined
          ? this.builder.paragraph(paragraph)
          : this.builder.heading(paragraph, depth);
      if (block !== undefined) {
        if (list !== undefined && block.kind === 'paragraph') {
          pendingList.push({ ...list, paragraph: block });
        } else {
          blocks.push(block);
        }
      }
      if (paragraph.textBoxes.length > 0) {
        flushList();
        for (const textBox of paragraph.textBoxes) {
          this.builder.separate('\n\n');
          blocks.push(...this.convert(textBox));
        }
      }
    }
    flushList();
    return blocks;
  }

  /** Anida los elementos según su nivel y separa listas contiguas distintas. */
  #buildLists(entries: readonly ListEntry[]): ParsedListBlock[] {
    const lists: ParsedListBlock[] = [];
    let index = 0;
    while (index < entries.length) {
      const first = entries[index]!;
      const items: ParsedListItemBlock[] = [];
      while (index < entries.length) {
        const entry = entries[index]!;
        if (
          entry.level < first.level ||
          entry.ordered !== first.ordered ||
          entry.listId !== first.listId
        ) {
          break;
        }
        index += 1;
        const nestedStart = index;
        while (index < entries.length && entries[index]!.level > first.level) {
          index += 1;
        }
        const children: ParsedBlock[] = [
          entry.paragraph,
          ...this.#buildLists(entries.slice(nestedStart, index)),
        ];
        items.push({
          id: this.builder.nextBlockId(),
          kind: 'list_item',
          children,
          range: spanOf(children),
        });
      }
      lists.push({
        id: this.builder.nextBlockId(),
        kind: 'list',
        ordered: first.ordered,
        children: items,
        range: spanOf(items),
      });
    }
    return lists;
  }

  #convertTable(table: XmlElement): ParsedBlock[] {
    const rows: ParsedTableRowBlock[] = [];
    for (const row of flattenContainers(table, 'tr')) {
      const cells: ParsedTableCellBlock[] = [];
      for (const cell of flattenContainers(row, 'tc')) {
        if (cells.length > 0) {
          this.builder.append('\t');
        }
        const id = this.builder.nextBlockId();
        cells.push({
          id,
          kind: 'table_cell',
          ...this.builder.appendRun(this.#cellRun(cell), id),
        });
      }
      if (cells.length > 0) {
        rows.push({
          id: this.builder.nextBlockId(),
          kind: 'table_row',
          children: cells,
          range: spanOf(cells),
        });
        this.builder.separate('\n');
      }
    }
    return rows.some((row) => row.children.some((cell) => cell.text !== ''))
      ? [
          {
            id: this.builder.nextBlockId(),
            kind: 'table',
            children: rows,
            range: spanOf(rows),
          },
        ]
      : [];
  }

  /** Une los párrafos de una celda, incluidos los de tablas anidadas. */
  #cellRun(container: XmlElement): ExtractedRun {
    let text = '';
    const links: MutableLink[] = [];
    for (const element of flattenContainers(container)) {
      const runs =
        element.name === 'tbl'
          ? flattenContainers(element, 'tr')
              .flatMap((row) => flattenContainers(row, 'tc'))
              .map((cell) => this.#cellRun(cell))
          : [new ParagraphReader(this.relationships).read(element)];
      for (const run of runs) {
        if (run.text === '') {
          continue;
        }
        text += text === '' ? '' : '\n';
        const offset = text.length;
        text += run.text;
        links.push(
          ...run.links.map((link) => ({
            start: link.start + offset,
            end: link.end + offset,
            target: link.target,
          })),
        );
      }
    }
    return { text, links };
  }
}

/** Busca los elementos pedidos atravesando envoltorios (`sdt`, `ins`, `customXml`…). */
function flattenContainers(
  element: XmlElement,
  ...names: readonly string[]
): XmlElement[] {
  const wanted = names.length === 0 ? ['p', 'tbl'] : names;
  return childElements(element).flatMap((child) =>
    wanted.includes(child.name)
      ? [child]
      : IGNORED.has(child.name)
        ? []
        : flattenContainers(child, ...wanted),
  );
}
