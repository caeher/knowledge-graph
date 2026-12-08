import {
  spanOf,
  type ExtractedDocumentBuilder,
  type ExtractedRun,
  type ParsedBlock,
  type ParsedHeadingBlock,
  type ParsedListItemBlock,
  type ParsedTableCellBlock,
  type ParsedTableRowBlock,
} from '@caeher/knowledge-graph-contracts';

import { shouldSkipElement } from './dom-skip.js';

const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

const BLOCK_TAGS: ReadonlySet<string> = new Set(
  (
    'address article aside blockquote body center dd details dialog div dl dt ' +
    'fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr ' +
    'legend li main menu nav ol p pre search section summary table caption ' +
    'thead tbody tfoot tr td th ul'
  ).split(' '),
);

function tagOf(element: Element): string {
  return element.tagName.toLowerCase();
}

function isElement(node: Node): node is Element {
  return node.nodeType === ELEMENT_NODE;
}

/** Texto en línea con los espacios colapsados como en un navegador. */
class InlineCollector {
  #text = '';
  readonly #links: { start: number; end: number; target: string }[] = [];

  add(node: Node): void {
    if (node.nodeType === TEXT_NODE) {
      this.#write((node.textContent ?? '').replace(/[ \t\r\n\f]+/g, ' '));
      return;
    }
    if (!isElement(node) || shouldSkipElement(node)) {
      return;
    }
    const tag = tagOf(node);
    if (tag === 'br') {
      this.#text = `${this.#text.trimEnd()}\n`;
      return;
    }
    if (tag === 'img') {
      this.#write(node.getAttribute('alt')?.trim() ?? '');
      return;
    }
    const isBlock = BLOCK_TAGS.has(tag);
    if (isBlock) {
      this.#breakLine();
    }
    const start = this.#text.length;
    for (const child of [...node.childNodes]) {
      this.add(child);
    }
    const target = tag === 'a' ? linkTarget(node) : undefined;
    if (target !== undefined) {
      this.#links.push({
        start: Math.min(start, this.#text.length),
        end: this.#text.length,
        target,
      });
    }
    if (isBlock) {
      this.#breakLine();
    }
  }

  take(): ExtractedRun {
    const run = { text: this.#text, links: [...this.#links] };
    this.#text = '';
    this.#links.length = 0;
    return run;
  }

  #write(text: string): void {
    this.#text += /(?:^|\s)$/.test(this.#text) ? text.replace(/^ /, '') : text;
  }

  #breakLine(): void {
    if (this.#text !== '' && !this.#text.endsWith('\n')) {
      this.#text += '\n';
    }
  }
}

/** Los `href` ya están resueltos; los que ejecutan código no son enlaces. */
function linkTarget(anchor: Element): string | undefined {
  const href = anchor.getAttribute('href')?.trim() ?? '';
  return href === '' || /^javascript:/i.test(href) ? undefined : href;
}

export class DomConverter {
  readonly #containsBlocks = new WeakMap<Element, boolean>();

  constructor(private readonly builder: ExtractedDocumentBuilder) {}

  /** Convierte el contenido agrupando en párrafos el texto suelto entre bloques. */
  convertChildren(parent: ParentNode): ParsedBlock[] {
    const blocks: ParsedBlock[] = [];
    const inline = new InlineCollector();
    const flush = () => {
      this.builder.separate('\n\n');
      blocks.push(...optional(this.builder.paragraph(inline.take())));
      this.builder.separate('\n\n');
    };
    for (const node of [...parent.childNodes]) {
      if (isElement(node) && this.#isBlock(node)) {
        flush();
        if (!shouldSkipElement(node)) {
          blocks.push(...this.#convertBlock(node));
        }
      } else {
        inline.add(node);
      }
    }
    flush();
    return blocks;
  }

  #isBlock(element: Element): boolean {
    let result = this.#containsBlocks.get(element);
    if (result === undefined) {
      result =
        BLOCK_TAGS.has(tagOf(element)) ||
        [...element.children].some((child) => this.#isBlock(child));
      this.#containsBlocks.set(element, result);
    }
    return result;
  }

  #convertBlock(element: Element): ParsedBlock[] {
    const tag = tagOf(element);
    switch (tag) {
      case 'h1':
      case 'h2':
      case 'h3':
      case 'h4':
      case 'h5':
      case 'h6': {
        const run = inlineRun(element);
        return optional(
          this.builder.heading(
            { ...run, text: run.text.replaceAll('\n', ' ') },
            Number(tag[1]) as ParsedHeadingBlock['depth'],
          ),
        );
      }
      case 'pre':
        return this.#convertCode(element);
      case 'blockquote': {
        const children = this.convertChildren(element);
        return children.length === 0
          ? []
          : [
              {
                id: this.builder.nextBlockId(),
                kind: 'blockquote',
                children,
                range: spanOf(children),
              },
            ];
      }
      case 'ul':
      case 'ol':
      case 'menu':
        return this.#convertList(element, tag === 'ol');
      case 'table':
        return this.#convertTable(element);
      case 'hr':
        return [
          {
            id: this.builder.nextBlockId(),
            kind: 'thematic_break',
            range: this.builder.append('---'),
          },
        ];
      case 'a': {
        // Tarjetas enlazadas: el enlace abarca todos los bloques que contiene.
        const children = this.convertChildren(element);
        const target = linkTarget(element);
        if (children.length > 0 && target !== undefined) {
          this.builder.addLink(spanOf(children), target, children[0]!.id);
        }
        return children;
      }
      default:
        return this.convertChildren(element);
    }
  }

  #convertCode(element: Element): ParsedBlock[] {
    const code = element.querySelector('code');
    const value = (element.textContent ?? '')
      .replace(/\r\n?/g, '\n')
      .replace(/^\n|\s+$/g, '');
    if (value === '') {
      return [];
    }
    const classes = [code, element]
      .map((node) => node?.getAttribute('class') ?? '')
      .join(' ');
    return [
      {
        id: this.builder.nextBlockId(),
        kind: 'code_block',
        lang:
          /(?:^|\s)lang(?:uage)?-([\w+#.-]+)/.exec(classes)?.[1] ??
          element.getAttribute('data-lang') ??
          undefined,
        value,
        range: this.builder.append(value),
      },
    ];
  }

  #convertList(element: Element, ordered: boolean): ParsedBlock[] {
    const items: ParsedListItemBlock[] = [];
    for (const child of [...element.children]) {
      if (shouldSkipElement(child)) {
        continue;
      }
      // Es habitual encontrar sublistas como hijas directas, sin su `li`.
      const children =
        tagOf(child) === 'li'
          ? this.convertChildren(child)
          : this.#convertBlock(child);
      if (children.length > 0) {
        items.push({
          id: this.builder.nextBlockId(),
          kind: 'list_item',
          children,
          range: spanOf(children),
        });
      }
    }
    return items.length === 0
      ? []
      : [
          {
            id: this.builder.nextBlockId(),
            kind: 'list',
            ordered,
            children: items,
            range: spanOf(items),
          },
        ];
  }

  #convertTable(table: Element): ParsedBlock[] {
    const blocks: ParsedBlock[] = [];
    const sections = [...table.children].filter(
      (child) => !shouldSkipElement(child),
    );
    for (const caption of sections) {
      if (tagOf(caption) === 'caption') {
        blocks.push(...this.convertChildren(caption));
      }
    }
    const rows: ParsedTableRowBlock[] = [];
    // Solo las filas propias: las de tablas anidadas son texto de su celda.
    const rowElements = sections.flatMap((child) =>
      tagOf(child) === 'tr'
        ? [child]
        : [...child.children].filter((row) => tagOf(row) === 'tr'),
    );
    for (const row of rowElements) {
      const cells: ParsedTableCellBlock[] = [];
      for (const cell of [...row.children]) {
        if (!/^t[dh]$/i.test(cell.tagName) || shouldSkipElement(cell)) {
          continue;
        }
        if (cells.length > 0) {
          this.builder.append('\t');
        }
        const id = this.builder.nextBlockId();
        cells.push({
          id,
          kind: 'table_cell',
          ...this.builder.appendRun(inlineRun(cell), id),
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
    if (rows.some((row) => row.children.some((cell) => cell.text !== ''))) {
      blocks.push({
        id: this.builder.nextBlockId(),
        kind: 'table',
        children: rows,
        range: spanOf(rows),
      });
    }
    return blocks;
  }
}

function inlineRun(element: Element): ExtractedRun {
  const inline = new InlineCollector();
  for (const child of [...element.childNodes]) {
    inline.add(child);
  }
  return inline.take();
}

function optional<T>(value: T | undefined): T[] {
  return value === undefined ? [] : [value];
}
