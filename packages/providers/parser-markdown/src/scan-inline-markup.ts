import type {
  ParsedLink,
  ParsedTag,
  SourceTextRange,
} from '@caeher/knowledge-graph-contracts';

import { parseWikilinkTarget } from './parse-wikilink-target.js';

const WIKILINK_PATTERN = /(?<!\\)(!?)\[\[([^[\]\r\n]+)\]\]/g;
/** No puede ir pegada a una palabra, a una URL ni a una entidad HTML (`&#39;`). */
const TAG_PATTERN =
  /(?<![\p{L}\p{M}\p{N}_/\\&#])#([\p{L}\p{M}\p{N}_-]+(?:\/[\p{L}\p{M}\p{N}_-]+)*)/gu;

export function scanWikilinksAndTagsInSegment(options: {
  readonly text: string;
  readonly baseOffset: number;
  readonly blockId?: string | undefined;
  readonly excluded: readonly SourceTextRange[];
}): { readonly links: ParsedLink[]; readonly tags: ParsedTag[] } {
  const { text, baseOffset, blockId } = options;
  const links: ParsedLink[] = [];
  const tags: ParsedTag[] = [];
  const occupied = [...options.excluded];

  const freeRange = (match: RegExpExecArray): SourceTextRange | undefined => {
    const start = baseOffset + match.index;
    const end = start + match[0].length;
    return occupied.some((range) => start < range.end && range.start < end)
      ? undefined
      : { start, end };
  };

  for (const match of text.matchAll(WIKILINK_PATTERN)) {
    const range = freeRange(match);
    if (range !== undefined) {
      // Dentro de una tabla, el separador del alias se escribe `\|`.
      const parts = parseWikilinkTarget(match[2]!.replaceAll('\\|', '|'));
      links.push({
        kind: match[1] === '!' ? 'embed' : 'wikilink',
        range,
        blockId,
        target: parts.target,
        label: parts.label,
        heading: parts.heading,
        blockRef: parts.blockRef,
      });
    }
  }
  occupied.push(...links.map((link) => link.range));

  for (const match of text.matchAll(TAG_PATTERN)) {
    const range = freeRange(match);
    // `#123` suele ser una referencia numérica, no una etiqueta.
    if (range !== undefined && /\p{L}/u.test(match[1]!)) {
      tags.push({ range, blockId, path: match[1]! });
    }
  }
  return { links, tags };
}
