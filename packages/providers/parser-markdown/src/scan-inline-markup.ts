import type {
  ParsedLink,
  ParsedTag,
  SourceTextRange,
} from '@knowledge-graph/contracts';

import { parseWikilinkTarget } from './parse-wikilink-target.js';

const WIKILINK_EMBED_PATTERN = /!\[\[([^\]]+)\]\]/g;
const WIKILINK_PATTERN = /\[\[([^\]]+)\]\]/g;
const TAG_PATTERN = /#([A-Za-z][\w/-]*)/g;

function pushUniqueRanges(
  ranges: SourceTextRange[],
  next: SourceTextRange,
): void {
  for (const existing of ranges) {
    if (existing.start <= next.start && existing.end >= next.end) {
      return;
    }
  }
  ranges.push(next);
}

export function scanWikilinksAndTagsInSegment(options: {
  readonly text: string;
  readonly baseOffset: number;
  readonly blockId?: string | undefined;
  readonly excluded: readonly SourceTextRange[];
}): { readonly links: ParsedLink[]; readonly tags: ParsedTag[] } {
  const links: ParsedLink[] = [];
  const tags: ParsedTag[] = [];

  const overlaps = (
    start: number,
    end: number,
    range: SourceTextRange,
  ): boolean => start < range.end && range.start < end;

  const isExcluded = (start: number, end: number): boolean =>
    options.excluded.some((range) => overlaps(start, end, range));

  const occupied: SourceTextRange[] = [...options.excluded];

  const scan = (
    pattern: RegExp,
    onMatch: (match: RegExpExecArray, range: SourceTextRange) => void,
    occupyRange: boolean,
  ): void => {
    pattern.lastIndex = 0;
    let match = pattern.exec(options.text);
    while (match !== null) {
      const localStart = match.index;
      const localEnd = localStart + match[0].length;
      const range: SourceTextRange = {
        start: options.baseOffset + localStart,
        end: options.baseOffset + localEnd,
      };
      if (!isExcluded(range.start, range.end)) {
        onMatch(match, range);
        if (occupyRange) {
          occupied.push(range);
        }
      }
      match = pattern.exec(options.text);
    }
  };

  const isOccupied = (start: number, end: number): boolean =>
    occupied.some((range) => overlaps(start, end, range));

  scan(
    WIKILINK_EMBED_PATTERN,
    (match, range) => {
      const inner = match[1] ?? '';
      const parts = parseWikilinkTarget(inner);
      links.push({
        kind: 'embed',
        range,
        blockId: options.blockId,
        target: parts.target,
        label: parts.label,
        heading: parts.heading,
        blockRef: parts.blockRef,
      });
    },
    true,
  );

  scan(
    WIKILINK_PATTERN,
    (match, range) => {
      if (options.text[match.index - 1] === '!') {
        return;
      }
      const inner = match[1] ?? '';
      const parts = parseWikilinkTarget(inner);
      links.push({
        kind: 'wikilink',
        range,
        blockId: options.blockId,
        target: parts.target,
        label: parts.label,
        heading: parts.heading,
        blockRef: parts.blockRef,
      });
    },
    true,
  );

  scan(
    TAG_PATTERN,
    (match, range) => {
      if (isOccupied(range.start, range.end)) {
        return;
      }
      const path = match[1] ?? '';
      if (path === '') {
        return;
      }
      tags.push({
        range,
        blockId: options.blockId,
        path,
      });
    },
    false,
  );

  return { links, tags };
}

export function collectExcludedInlineRanges(
  text: string,
  baseOffset: number,
): SourceTextRange[] {
  const ranges: SourceTextRange[] = [];
  const inlineCodePattern = /`[^`\n]+`/g;
  inlineCodePattern.lastIndex = 0;
  let match = inlineCodePattern.exec(text);
  while (match !== null) {
    pushUniqueRanges(ranges, {
      start: baseOffset + match.index,
      end: baseOffset + match.index + match[0].length,
    });
    match = inlineCodePattern.exec(text);
  }
  return ranges;
}
