import type {
  ParsedBlock,
  ParsedLink,
  ParsedTag,
  SourceTextRange,
} from '@caeher/knowledge-graph-contracts';

import { scanWikilinksAndTagsInSegment } from './scan-inline-markup.js';

export function scanDocumentInlineMarkup(
  content: string,
  blocks: readonly ParsedBlock[],
  /** Código en línea, enlaces y HTML de cada bloque. */
  excludedByBlock: ReadonlyMap<string, readonly SourceTextRange[]>,
): { readonly links: ParsedLink[]; readonly tags: ParsedTag[] } {
  const links: ParsedLink[] = [];
  const tags: ParsedTag[] = [];

  const walk = (block: ParsedBlock): void => {
    switch (block.kind) {
      case 'code_block':
        return;
      case 'paragraph':
      case 'heading':
      case 'table_cell': {
        const slice = content.slice(block.range.start, block.range.end);
        const found = scanWikilinksAndTagsInSegment({
          text: slice,
          baseOffset: block.range.start,
          blockId: block.id,
          excluded: excludedByBlock.get(block.id) ?? [],
        });
        links.push(...found.links);
        tags.push(...found.tags);
        return;
      }
      case 'blockquote':
      case 'list':
      case 'list_item':
        for (const child of block.children) {
          walk(child);
        }
        return;
      case 'table':
        for (const row of block.children) {
          for (const cell of row.children) {
            walk(cell);
          }
        }
        return;
      default:
        return;
    }
  };

  for (const block of blocks) {
    walk(block);
  }

  return { links, tags };
}
