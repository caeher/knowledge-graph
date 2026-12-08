import type {
  ParsedBlock,
  ParsedHeadingBlock,
  ParsedLink,
  SourceTextRange,
} from '@caeher/knowledge-graph-contracts';
import type {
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

/** Nodos en línea cuyo contenido no se busca. */
const OPAQUE_INLINE: ReadonlySet<string> = new Set([
  'inlineCode',
  'html',
  'link',
  'linkReference',
  'image',
  'imageReference',
]);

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
      case 'image':
      case 'imageReference':
        output += node.alt ?? '';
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

export interface MdastConversionResult {
  readonly blocks: ParsedBlock[];
  readonly headings: ParsedHeadingBlock[];
  readonly markdownLinks: ParsedLink[];
  /** Rangos en línea que no contienen wikilinks ni etiquetas, por bloque. */
  readonly excludedByBlock: ReadonlyMap<string, readonly SourceTextRange[]>;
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

  const excludedByBlock = new Map<string, SourceTextRange[]>();
  const definitions = new Map<string, string>();
  visit(root, 'definition', (definition) => {
    // Si se repite una referencia, Markdown usa la primera.
    if (!definitions.has(definition.identifier)) {
      definitions.set(definition.identifier, definition.url);
    }
  });

  const collectInline = (
    node: Paragraph | Heading | TableCell,
    blockId: string,
  ): void => {
    const excluded: SourceTextRange[] = [];
    visit(node, (child) => {
      const range = rangeFromPosition(child.position, bodyOffset);
      if (range === undefined || !OPAQUE_INLINE.has(child.type)) {
        return;
      }
      excluded.push(range);
      if (child.type === 'link' || child.type === 'linkReference') {
        const target =
          child.type === 'link' ? child.url : definitions.get(child.identifier);
        if (target !== undefined) {
          markdownLinks.push({
            kind: 'markdown',
            range,
            blockId,
            target,
            label: textFromPhrasing(child.children),
          });
        }
      }
    });
    excludedByBlock.set(blockId, excluded);
  };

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
      case 'footnoteDefinition':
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
    collectInline(node, block.id);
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
    collectInline(node, heading.id);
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
    const id = nextBlockId();
    collectInline(node, id);
    return {
      id,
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

  return { blocks, headings, markdownLinks, excludedByBlock };
}
