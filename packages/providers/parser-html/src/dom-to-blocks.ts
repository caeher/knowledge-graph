import type {
  ParsedBlock,
  ParsedHeadingBlock,
  ParsedLink,
  SourceTextRange,
} from '@knowledge-graph/contracts';

import { createIdGenerator } from './create-id-generator.js';
import { shouldSkipElement } from './dom-skip.js';
import { resolveUrl } from './resolve-url.js';
import { SourceRangeLocator } from './source-range-locator.js';

const HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

type BlockConvertResult = {
  readonly blocks: ParsedBlock[];
  readonly headings: ParsedHeadingBlock[];
  readonly links: ParsedLink[];
};

interface ConvertContext {
  readonly source: string;
  readonly baseUrl: string | undefined;
  readonly locator: SourceRangeLocator;
  readonly nextBlockId: () => string;
  readonly nextSectionId: () => string;
}

export function convertDomRootToBlocks(
  root: ParentNode,
  source: string,
  baseUrl: string | undefined,
): BlockConvertResult {
  const ctx: ConvertContext = {
    source,
    baseUrl,
    locator: new SourceRangeLocator(source),
    nextBlockId: createIdGenerator('b'),
    nextSectionId: createIdGenerator('s'),
  };
  const state: BlockConvertResult = {
    blocks: [],
    headings: [],
    links: [],
  };

  for (const child of [...root.childNodes]) {
    convertNode(child, ctx, state);
  }

  return state;
}

function convertNode(
  node: Node,
  ctx: ConvertContext,
  state: BlockConvertResult,
): void {
  if (node.nodeType === node.TEXT_NODE) {
    const text = node.textContent?.trim() ?? '';
    if (text === '') {
      return;
    }
    const range = ctx.locator.locateByText(text);
    const id = ctx.nextBlockId();
    state.blocks.push({ id, kind: 'paragraph', text, range });
    return;
  }

  if (node.nodeType !== node.ELEMENT_NODE) {
    return;
  }

  const element = node as Element;
  if (shouldSkipElement(element)) {
    return;
  }

  const tag = element.tagName.toLowerCase();

  if (HEADING_TAGS.has(tag)) {
    const depth = headingDepth(tag);
    if (depth === undefined) {
      return;
    }
    const text = normalizedInnerText(element);
    if (text === '') {
      return;
    }
    const range = ctx.locator.locateByHtml(element.outerHTML);
    const id = ctx.nextBlockId();
    const sectionId = ctx.nextSectionId();
    const heading: ParsedHeadingBlock = {
      id,
      kind: 'heading',
      depth,
      text,
      sectionId,
      range,
    };
    state.blocks.push(heading);
    state.headings.push(heading);
    collectLinksFromElement(element, id, range, ctx, state);
    return;
  }

  switch (tag) {
    case 'p':
      appendParagraph(element, ctx, state);
      return;
    case 'pre':
      appendCodeBlock(element, ctx, state);
      return;
    case 'blockquote':
      appendBlockquote(element, ctx, state);
      return;
    case 'ul':
    case 'ol':
      appendList(element, tag === 'ol', ctx, state);
      return;
    case 'table':
      appendTable(element, ctx, state);
      return;
    case 'hr': {
      const range = ctx.locator.locateByHtml(element.outerHTML);
      state.blocks.push({
        id: ctx.nextBlockId(),
        kind: 'thematic_break',
        range,
      });
      return;
    }
    case 'article':
    case 'main':
    case 'section':
    case 'div':
    case 'body':
    case 'header':
    case 'footer':
    case 'nav':
    case 'aside':
      for (const child of [...element.childNodes]) {
        convertNode(child, ctx, state);
      }
      return;
    case 'li':
      appendParagraph(element, ctx, state);
      return;
    default: {
      const text = normalizedInnerText(element);
      if (text !== '') {
        appendParagraph(element, ctx, state);
      }
      return;
    }
  }
}

function appendParagraph(
  element: Element,
  ctx: ConvertContext,
  state: BlockConvertResult,
): void {
  const text = normalizedInnerText(element);
  if (text === '') {
    return;
  }
  const range = ctx.locator.locateByHtml(element.outerHTML);
  const id = ctx.nextBlockId();
  state.blocks.push({ id, kind: 'paragraph', text, range });
  collectLinksFromElement(element, id, range, ctx, state);
}

function appendCodeBlock(
  element: Element,
  ctx: ConvertContext,
  state: BlockConvertResult,
): void {
  const codeChild = element.querySelector('code');
  const lang =
    codeChild?.getAttribute('class')?.match(/language-([\w-]+)/)?.[1] ??
    element.getAttribute('data-lang') ??
    undefined;
  const value = (codeChild ?? element).textContent ?? '';
  if (value === '') {
    return;
  }
  const range = ctx.locator.locateByHtml(element.outerHTML);
  state.blocks.push({
    id: ctx.nextBlockId(),
    kind: 'code_block',
    lang: lang ?? undefined,
    value,
    range,
  });
}

function appendBlockquote(
  element: Element,
  ctx: ConvertContext,
  state: BlockConvertResult,
): void {
  const range = ctx.locator.locateByHtml(element.outerHTML);
  const id = ctx.nextBlockId();
  const nestedState: BlockConvertResult = {
    blocks: [],
    headings: [],
    links: [],
  };
  for (const child of [...element.childNodes]) {
    convertNode(child, ctx, nestedState);
  }
  state.blocks.push({
    id,
    kind: 'blockquote',
    children: nestedState.blocks,
    range,
  });
  state.headings.push(...nestedState.headings);
  state.links.push(...nestedState.links);
}

function appendList(
  element: Element,
  ordered: boolean,
  ctx: ConvertContext,
  state: BlockConvertResult,
): void {
  const range = ctx.locator.locateByHtml(element.outerHTML);
  const listId = ctx.nextBlockId();
  const itemBlocks: Extract<ParsedBlock, { kind: 'list_item' }>[] = [];

  for (const li of [...element.querySelectorAll(':scope > li')]) {
    const itemId = ctx.nextBlockId();
    const nestedState: BlockConvertResult = {
      blocks: [],
      headings: [],
      links: [],
    };
    for (const child of [...li.childNodes]) {
      convertNode(child, ctx, nestedState);
    }
    itemBlocks.push({
      id: itemId,
      kind: 'list_item',
      children: nestedState.blocks,
      range: { start: range.start, end: range.end },
    });
    state.headings.push(...nestedState.headings);
    state.links.push(...nestedState.links);
  }

  if (itemBlocks.length === 0) {
    return;
  }

  state.blocks.push({
    id: listId,
    kind: 'list',
    ordered,
    children: itemBlocks,
    range,
  });
}

function appendTable(
  element: Element,
  ctx: ConvertContext,
  state: BlockConvertResult,
): void {
  const range = ctx.locator.locateByHtml(element.outerHTML);
  const tableId = ctx.nextBlockId();
  const rowBlocks: Extract<ParsedBlock, { kind: 'table_row' }>[] = [];

  for (const row of element.querySelectorAll('tr')) {
    const rowId = ctx.nextBlockId();
    const cells: Extract<ParsedBlock, { kind: 'table_cell' }>[] = [];
    for (const cell of [...row.querySelectorAll('th, td')]) {
      const cellText = normalizedInnerText(cell);
      cells.push({
        id: ctx.nextBlockId(),
        kind: 'table_cell',
        text: cellText,
        range: { start: range.start, end: range.end },
      });
    }
    if (cells.length === 0) {
      continue;
    }
    rowBlocks.push({
      id: rowId,
      kind: 'table_row',
      children: cells,
      range: { start: range.start, end: range.end },
    });
  }

  if (rowBlocks.length === 0) {
    return;
  }

  state.blocks.push({
    id: tableId,
    kind: 'table',
    children: rowBlocks,
    range,
  });
}

function collectLinksFromElement(
  element: Element,
  blockId: string,
  blockRange: SourceTextRange,
  ctx: ConvertContext,
  state: BlockConvertResult,
): void {
  for (const anchor of element.querySelectorAll('a[href]')) {
    const href = anchor.getAttribute('href');
    if (href === null || href === '') {
      continue;
    }
    const label = normalizedInnerText(anchor);
    const resolved = resolveUrl(href, ctx.baseUrl);
    const linkRange = ctx.locator.locateByHtml(anchor.outerHTML);
    state.links.push({
      kind: 'markdown',
      range:
        linkRange.start >= blockRange.start && linkRange.end <= blockRange.end
          ? linkRange
          : blockRange,
      blockId,
      target: resolved,
      label: label === '' ? undefined : label,
    });
  }
}

function normalizedInnerText(element: Element): string {
  return (element.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function headingDepth(tag: string): 1 | 2 | 3 | 4 | 5 | 6 | undefined {
  switch (tag) {
    case 'h1':
      return 1;
    case 'h2':
      return 2;
    case 'h3':
      return 3;
    case 'h4':
      return 4;
    case 'h5':
      return 5;
    case 'h6':
      return 6;
    default:
      return undefined;
  }
}
