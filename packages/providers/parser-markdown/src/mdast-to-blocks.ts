import type {
  ParsedBlock,
  ParsedHeadingBlock,
  ParsedLink,
  SourceTextRange,
} from '@knowledge-graph/contracts';
import type {
  BlockContent,
  Code,
  Heading,
  Html,
  List,
  ListItem,
  Paragraph,
  PhrasingContent,
  Root,
  RootContent,
  Table,
  TableCell,
  TableRow,
  ThematicBreak,
} from 'mdast';
import { visit } from 'unist-util-visit';

import { createIdGenerator } from './create-id-generator.js';
import { assertRange, rangeFromPosition } from './source-range.js';

function textFromPhrasing(nodes: readonly PhrasingContent[]): string {
  let output = '';
  for (const node of nodes) {
    switch (node.type) {
      case 'text':
        output += node.value;
        break;
      case 'inlineCode':
        output += node.value;
        break;
      case 'break':
        output += '\n';
        break;
      default:
        if ('children' in node && Array.isArray(node.children)) {
          output += textFromPhrasing(node.children as PhrasingContent[]);
        }
        break;
    }
  }
  return output;
}

function textFromBlock(nodes: readonly BlockContent[]): string {
  const parts: string[] = [];
  for (const node of nodes) {
    if (node.type === 'paragraph') {
      parts.push(textFromPhrasing(node.children));
    } else {
      parts.push(textFromNodes([node]));
    }
  }
  return parts.join('\n');
}

function textFromNodes(nodes: readonly RootContent[]): string {
  const parts: string[] = [];
  for (const node of nodes) {
    switch (node.type) {
      case 'paragraph':
        parts.push(textFromPhrasing(node.children));
        break;
      case 'heading':
        parts.push(textFromPhrasing(node.children));
        break;
      case 'code':
        parts.push(node.value);
        break;
      case 'html':
        parts.push(node.value);
        break;
      case 'table':
        for (const row of node.children) {
          const cells = row.children.map((cell) =>
            textFromPhrasing(cell.children),
          );
          parts.push(cells.join('\t'));
        }
        break;
      default:
        if ('children' in node && Array.isArray(node.children)) {
          parts.push(textFromBlock(node.children as BlockContent[]));
        }
        break;
    }
  }
  return parts.join('\n');
}

export interface MdastConversionResult {
  readonly blocks: ParsedBlock[];
  readonly headings: ParsedHeadingBlock[];
  readonly markdownLinks: ParsedLink[];
}

export function convertMdastToBlocks(
  root: Root,
  bodyOffset: number,
): MdastConversionResult {
  const nextBlockId = createIdGenerator('b');
  const nextSectionId = createIdGenerator('s');
  const blocks: ParsedBlock[] = [];
  const headings: ParsedHeadingBlock[] = [];
  const markdownLinks: ParsedLink[] = [];

  const convertRootContent = (node: RootContent): ParsedBlock | undefined => {
    switch (node.type) {
      case 'paragraph': {
        return convertParagraph(node);
      }
      case 'heading': {
        return convertHeading(node);
      }
      case 'code': {
        return convertCode(node);
      }
      case 'blockquote': {
        const children = node.children
          .map((child) => convertRootContent(child))
          .filter((child): child is ParsedBlock => child !== undefined);
        const range = assertRange(
          rangeFromPosition(node.position, bodyOffset),
          bodyOffset,
          bodyOffset,
        );
        return {
          id: nextBlockId(),
          kind: 'blockquote',
          range,
          children,
        };
      }
      case 'list': {
        return convertList(node);
      }
      case 'table': {
        return convertTable(node);
      }
      case 'thematicBreak': {
        return convertThematicBreak(node);
      }
      case 'html': {
        return convertHtml(node);
      }
      default:
        return undefined;
    }
  };

  const convertParagraph = (node: Paragraph): ParsedBlock => {
    const range = assertRange(
      rangeFromPosition(node.position, bodyOffset),
      bodyOffset,
      bodyOffset,
    );
    const block: ParsedBlock = {
      id: nextBlockId(),
      kind: 'paragraph',
      range,
      text: textFromPhrasing(node.children),
    };
    visit(node, 'link', (linkNode) => {
      const linkRange = rangeFromPosition(linkNode.position, bodyOffset);
      if (linkRange === undefined) {
        return;
      }
      markdownLinks.push({
        kind: 'markdown',
        range: linkRange,
        blockId: block.id,
        target: linkNode.url,
        label: textFromPhrasing(linkNode.children),
      });
    });
    return block;
  };

  const convertHeading = (node: Heading): ParsedHeadingBlock => {
    const depth = node.depth;
    if (depth < 1 || depth > 6) {
      throw new Error(`Unsupported heading depth: ${depth}`);
    }
    const range = assertRange(
      rangeFromPosition(node.position, bodyOffset),
      bodyOffset,
      bodyOffset,
    );
    const sectionId = nextSectionId();
    const heading: ParsedHeadingBlock = {
      id: nextBlockId(),
      kind: 'heading',
      range,
      depth: depth as 1 | 2 | 3 | 4 | 5 | 6,
      text: textFromPhrasing(node.children),
      sectionId,
    };
    headings.push(heading);
    visit(node, 'link', (linkNode) => {
      const linkRange = rangeFromPosition(linkNode.position, bodyOffset);
      if (linkRange === undefined) {
        return;
      }
      markdownLinks.push({
        kind: 'markdown',
        range: linkRange,
        blockId: heading.id,
        target: linkNode.url,
        label: textFromPhrasing(linkNode.children),
      });
    });
    return heading;
  };

  const convertCode = (node: Code): ParsedBlock => {
    const range = assertRange(
      rangeFromPosition(node.position, bodyOffset),
      bodyOffset,
      bodyOffset,
    );
    return {
      id: nextBlockId(),
      kind: 'code_block',
      range,
      lang: node.lang ?? undefined,
      value: node.value,
    };
  };

  const convertList = (node: List): ParsedBlock => {
    const range = assertRange(
      rangeFromPosition(node.position, bodyOffset),
      bodyOffset,
      bodyOffset,
    );
    const children = node.children.map((item) => convertListItem(item));
    return {
      id: nextBlockId(),
      kind: 'list',
      range,
      ordered: node.ordered ?? false,
      children,
    };
  };

  const convertListItem = (
    node: ListItem,
  ): ParsedBlock & { kind: 'list_item' } => {
    const range = assertRange(
      rangeFromPosition(node.position, bodyOffset),
      bodyOffset,
      bodyOffset,
    );
    const children = node.children
      .map((child) => convertRootContent(child))
      .filter((child): child is ParsedBlock => child !== undefined);
    return {
      id: nextBlockId(),
      kind: 'list_item',
      range,
      children,
    };
  };

  const convertTable = (node: Table): ParsedBlock => {
    const range = assertRange(
      rangeFromPosition(node.position, bodyOffset),
      bodyOffset,
      bodyOffset,
    );
    const align = node.align ?? undefined;
    const children = node.children.map((row) => convertTableRow(row));
    return {
      id: nextBlockId(),
      kind: 'table',
      range,
      align,
      children,
    };
  };

  const convertTableRow = (
    node: TableRow,
  ): ParsedBlock & { kind: 'table_row' } => {
    const range = assertRange(
      rangeFromPosition(node.position, bodyOffset),
      bodyOffset,
      bodyOffset,
    );
    const children = node.children.map((cell) => convertTableCell(cell));
    return {
      id: nextBlockId(),
      kind: 'table_row',
      range,
      children,
    };
  };

  const convertTableCell = (
    node: TableCell,
  ): ParsedBlock & { kind: 'table_cell' } => {
    const range = assertRange(
      rangeFromPosition(node.position, bodyOffset),
      bodyOffset,
      bodyOffset,
    );
    return {
      id: nextBlockId(),
      kind: 'table_cell',
      range,
      text: textFromPhrasing(node.children),
    };
  };

  const convertThematicBreak = (node: ThematicBreak): ParsedBlock => {
    const range = assertRange(
      rangeFromPosition(node.position, bodyOffset),
      bodyOffset,
      bodyOffset,
    );
    return {
      id: nextBlockId(),
      kind: 'thematic_break',
      range,
    };
  };

  const convertHtml = (node: Html): ParsedBlock => {
    const range = assertRange(
      rangeFromPosition(node.position, bodyOffset),
      bodyOffset,
      bodyOffset,
    );
    return {
      id: nextBlockId(),
      kind: 'html',
      range,
      value: node.value,
    };
  };

  for (const child of root.children) {
    const block = convertRootContent(child);
    if (block !== undefined) {
      blocks.push(block);
    }
  }

  return { blocks, headings, markdownLinks };
}

export function rangesOfCodeBlocks(
  blocks: readonly ParsedBlock[],
): SourceTextRange[] {
  const ranges: SourceTextRange[] = [];
  const walk = (block: ParsedBlock): void => {
    if (block.kind === 'code_block') {
      ranges.push(block.range);
      return;
    }
    if (block.kind === 'blockquote' || block.kind === 'list_item') {
      for (const child of block.children) {
        walk(child);
      }
    }
    if (block.kind === 'list') {
      for (const child of block.children) {
        walk(child);
      }
    }
    if (block.kind === 'table') {
      for (const row of block.children) {
        for (const cell of row.children) {
          walk(cell);
        }
      }
    }
  };
  for (const block of blocks) {
    walk(block);
  }
  return ranges;
}
