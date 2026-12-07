import type {
  ParsedBlock,
  ParsedHeadingBlock,
  ParsedLink,
  SourceTextRange,
} from '@knowledge-graph/contracts';
import { XMLParser } from 'fast-xml-parser';

import type { DocumentRelationshipMap } from './parse-document-rels.js';
import { createIdGenerator } from './create-id-generator.js';

export interface OoxmlToBlocksResult {
  readonly blocks: readonly ParsedBlock[];
  readonly headings: readonly ParsedHeadingBlock[];
  readonly links: readonly ParsedLink[];
  readonly sourceLength: number;
}

export function ooxmlDocumentToBlocks(
  documentXml: string,
  relationships: DocumentRelationshipMap,
): OoxmlToBlocksResult {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '',
    removeNSPrefix: true,
    isArray: (name) =>
      name === 'p' ||
      name === 'r' ||
      name === 't' ||
      name === 'tr' ||
      name === 'tc',
  });
  const root = parser.parse(documentXml) as Record<string, unknown>;
  const body = (root.document as Record<string, unknown> | undefined)?.body as
    Record<string, unknown> | undefined;
  if (body === undefined) {
    return { blocks: [], headings: [], links: [], sourceLength: 0 };
  }

  const nextBlockId = createIdGenerator('b');
  const nextSectionId = createIdGenerator('s');
  const blocks: ParsedBlock[] = [];
  const headings: ParsedHeadingBlock[] = [];
  const links: ParsedLink[] = [];
  const sourceChunks: string[] = [];
  let offset = 0;

  const bodyChildren = collectBodyChildren(body);
  let pendingList:
    | {
        readonly ordered: boolean;
        readonly items: Extract<ParsedBlock, { kind: 'list_item' }>[];
        readonly rangeStart: number;
      }
    | undefined;

  const flushList = (): void => {
    if (pendingList === undefined) {
      return;
    }
    const rangeEnd = offset;
    blocks.push({
      id: nextBlockId(),
      kind: 'list',
      ordered: pendingList.ordered,
      children: pendingList.items,
      range: { start: pendingList.rangeStart, end: rangeEnd },
    });
    pendingList = undefined;
  };

  for (const child of bodyChildren) {
    if (child.kind === 'table') {
      flushList();
      const table = child.node;
      const { block, text } = tableToBlock(table, nextBlockId, offset);
      appendSource(sourceChunks, text);
      offset += text.length;
      blocks.push(block);
      continue;
    }

    const paragraph = child.node;
    collectParagraphRuns(paragraph, relationships, links, offset);
    const paragraphText = paragraphPlainText(paragraph);
    const listInfo = paragraphListInfo(paragraph);
    const headingDepth = paragraphHeadingDepth(paragraph);

    if (listInfo !== undefined) {
      const itemChildren = paragraphInlineBlocks(
        paragraph,
        nextBlockId,
        offset,
        relationships,
        links,
      );
      const itemText =
        paragraphText.length > 0
          ? paragraphText
          : inlineBlocksText(itemChildren);
      appendSource(sourceChunks, itemText);
      const range: SourceTextRange = {
        start: offset,
        end: offset + itemText.length,
      };
      offset += itemText.length;
      const listItem: Extract<ParsedBlock, { kind: 'list_item' }> = {
        id: nextBlockId(),
        kind: 'list_item',
        children:
          itemChildren.length > 0
            ? itemChildren
            : [{ id: nextBlockId(), kind: 'paragraph', text: itemText, range }],
        range,
      };
      if (
        pendingList !== undefined &&
        pendingList.ordered === listInfo.ordered
      ) {
        pendingList.items.push(listItem);
      } else {
        flushList();
        pendingList = {
          ordered: listInfo.ordered,
          items: [listItem],
          rangeStart: range.start,
        };
      }
      continue;
    }

    flushList();

    if (headingDepth !== undefined && paragraphText.trim() !== '') {
      const blockStart = offset;
      appendSource(sourceChunks, paragraphText);
      offset += paragraphText.length;
      const sectionId = nextSectionId();
      const heading: ParsedHeadingBlock = {
        id: nextBlockId(),
        kind: 'heading',
        depth: headingDepth,
        text: paragraphText.trim(),
        sectionId,
        range: { start: blockStart, end: offset },
      };
      blocks.push(heading);
      headings.push(heading);
      continue;
    }

    if (paragraphText.trim() === '') {
      continue;
    }

    const blockStart = offset;
    appendSource(sourceChunks, paragraphText);
    offset += paragraphText.length;
    blocks.push({
      id: nextBlockId(),
      kind: 'paragraph',
      text: paragraphText,
      range: { start: blockStart, end: offset },
    });
  }

  flushList();

  return {
    blocks,
    headings,
    links,
    sourceLength: offset,
  };
}

type BodyChild =
  | { readonly kind: 'paragraph'; readonly node: Record<string, unknown> }
  | { readonly kind: 'table'; readonly node: Record<string, unknown> };

function collectBodyChildren(body: Record<string, unknown>): BodyChild[] {
  const children: BodyChild[] = [];
  for (const [key, value] of Object.entries(body)) {
    if (key === 'p') {
      for (const paragraph of normalizeArray(value)) {
        if (isRecord(paragraph)) {
          children.push({ kind: 'paragraph', node: paragraph });
        }
      }
    }
    if (key === 'tbl') {
      for (const table of normalizeArray(value)) {
        if (isRecord(table)) {
          children.push({ kind: 'table', node: table });
        }
      }
    }
  }
  return children;
}

function tableToBlock(
  table: Record<string, unknown>,
  nextBlockId: () => string,
  offset: number,
): {
  readonly block: Extract<ParsedBlock, { kind: 'table' }>;
  readonly text: string;
} {
  const rows: Extract<ParsedBlock, { kind: 'table_row' }>[] = [];
  const textCells: string[] = [];
  const rangeStart = offset;
  for (const rowNode of normalizeArray(table.tr)) {
    if (!isRecord(rowNode)) {
      continue;
    }
    const cells: Extract<ParsedBlock, { kind: 'table_cell' }>[] = [];
    for (const cellNode of normalizeArray(rowNode.tc)) {
      if (!isRecord(cellNode)) {
        continue;
      }
      const cellParagraphs = normalizeArray(cellNode.p).filter(isRecord);
      const cellText = cellParagraphs
        .map((paragraph) => paragraphPlainText(paragraph))
        .filter((value) => value.length > 0)
        .join('\n');
      const cellStart =
        offset + textCells.join('\t').length + (textCells.length > 0 ? 1 : 0);
      const cellBlockId = nextBlockId();
      cells.push({
        id: cellBlockId,
        kind: 'table_cell',
        text: cellText,
        range: { start: cellStart, end: cellStart + cellText.length },
      });
      textCells.push(cellText);
    }
    const rowText = textCells.slice(-cells.length).join('\t');
    rows.push({
      id: nextBlockId(),
      kind: 'table_row',
      children: cells,
      range: { start: rangeStart, end: rangeStart + rowText.length },
    });
  }
  const tableText = textCells.join('\t');
  return {
    block: {
      id: nextBlockId(),
      kind: 'table',
      children: rows,
      range: { start: rangeStart, end: rangeStart + tableText.length },
    },
    text: tableText,
  };
}

function paragraphInlineBlocks(
  paragraph: Record<string, unknown>,
  nextBlockId: () => string,
  offset: number,
  relationships: DocumentRelationshipMap,
  links: ParsedLink[],
): ParsedBlock[] {
  const runs = collectParagraphRuns(paragraph, relationships, links, offset);
  if (runs.text.trim() === '') {
    return [];
  }
  return [
    {
      id: nextBlockId(),
      kind: 'paragraph',
      text: runs.text,
      range: {
        start: runs.rangeStart,
        end: runs.rangeStart + runs.text.length,
      },
    },
  ];
}

function collectParagraphRuns(
  paragraph: Record<string, unknown>,
  relationships: DocumentRelationshipMap,
  links: ParsedLink[],
  baseOffset: number,
): { readonly text: string; readonly rangeStart: number } {
  const chunks: string[] = [];
  let position = baseOffset;
  const rangeStart = baseOffset;

  for (const hyperlink of normalizeArray(paragraph.hyperlink)) {
    if (!isRecord(hyperlink)) {
      continue;
    }
    const relId = readString(hyperlink.id);
    const target = relId === undefined ? undefined : relationships.get(relId);
    const linkText = runsText(hyperlink);
    if (linkText.length === 0) {
      continue;
    }
    const linkStart = position;
    chunks.push(linkText);
    position += linkText.length;
    if (target !== undefined) {
      links.push({
        kind: 'markdown',
        range: { start: linkStart, end: position },
        target,
        label: linkText,
      });
    }
  }

  for (const run of normalizeArray(paragraph.r)) {
    if (!isRecord(run)) {
      continue;
    }
    const text = runsText(run);
    if (text.length === 0) {
      continue;
    }
    chunks.push(text);
    position += text.length;
  }

  return { text: chunks.join(''), rangeStart };
}

function runsText(node: Record<string, unknown>): string {
  const parts: string[] = [];
  if (node.t !== undefined) {
    parts.push(...textNodesToStrings(node.t));
  }
  for (const run of normalizeArray(node.r)) {
    if (isRecord(run)) {
      parts.push(runsText(run));
    }
  }
  for (const hyperlink of normalizeArray(node.hyperlink)) {
    if (isRecord(hyperlink)) {
      parts.push(runsText(hyperlink));
    }
  }
  return parts.join('');
}

function textNodesToStrings(value: unknown): string[] {
  if (typeof value === 'string') {
    return [value];
  }
  if (isRecord(value) && typeof value['#text'] === 'string') {
    return [value['#text']];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item) => textNodesToStrings(item));
  }
  return [];
}

function paragraphPlainText(paragraph: Record<string, unknown>): string {
  return runsText(paragraph);
}

function paragraphHeadingDepth(
  paragraph: Record<string, unknown>,
): 1 | 2 | 3 | 4 | 5 | 6 | undefined {
  const styleVal = readParagraphStyle(paragraph);
  if (styleVal === undefined) {
    return undefined;
  }
  const match = /^Heading(\d)$/i.exec(styleVal);
  if (match === null) {
    return undefined;
  }
  const depth = Number(match[1]);
  if (depth >= 1 && depth <= 6) {
    return depth as 1 | 2 | 3 | 4 | 5 | 6;
  }
  return undefined;
}

function paragraphListInfo(
  paragraph: Record<string, unknown>,
): { readonly ordered: boolean } | undefined {
  const pPr = paragraph.pPr;
  if (!isRecord(pPr)) {
    return undefined;
  }
  const numPr = pPr.numPr;
  if (!isRecord(numPr)) {
    return undefined;
  }
  const ilvl = readString(numPr.ilvl) ?? readAttribute(numPr.ilvl);
  void ilvl;
  return { ordered: false };
}

function readParagraphStyle(
  paragraph: Record<string, unknown>,
): string | undefined {
  const pPr = paragraph.pPr;
  if (!isRecord(pPr)) {
    return undefined;
  }
  const pStyle = pPr.pStyle;
  if (typeof pStyle === 'string') {
    return pStyle;
  }
  if (isRecord(pStyle)) {
    return readString(pStyle.val);
  }
  return undefined;
}

function inlineBlocksText(blocks: readonly ParsedBlock[]): string {
  return blocks
    .map((block) =>
      'text' in block && typeof block.text === 'string' ? block.text : '',
    )
    .join('');
}

function appendSource(chunks: string[], text: string): void {
  chunks.push(text);
}

function normalizeArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

function readAttribute(value: unknown): string | undefined {
  if (isRecord(value) && typeof value.val === 'string') {
    return value.val;
  }
  return undefined;
}
