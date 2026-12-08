import type { SourceTextRange } from '@caeher/knowledge-graph-contracts';

export function rangesOverlap(
  left: SourceTextRange,
  right: SourceTextRange,
): boolean {
  return left.start < right.end && right.start < left.end;
}

export function innermostSectionForRange<
  T extends { readonly range: SourceTextRange; readonly level: number },
>(sections: readonly T[], range: SourceTextRange): T | undefined {
  const covering = sections.filter(
    (section) =>
      section.range.start <= range.start && range.end <= section.range.end,
  );
  if (covering.length === 0) {
    return undefined;
  }
  return [...covering].sort((left, right) => right.level - left.level)[0];
}
