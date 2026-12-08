import type { SourceTextRange } from '@caeher/knowledge-graph-contracts';
import type { Point } from 'unist';

interface NodePosition {
  readonly start?: Point | undefined;
  readonly end?: Point | undefined;
}

export function rangeFromPosition(
  position: NodePosition | null | undefined,
  bodyOffset: number,
): SourceTextRange | undefined {
  const startOffset = position?.start?.offset;
  const endOffset = position?.end?.offset;
  if (startOffset === undefined || endOffset === undefined) {
    return undefined;
  }
  return {
    start: startOffset + bodyOffset,
    end: endOffset + bodyOffset,
  };
}

export function assertRange(
  range: SourceTextRange | undefined,
  fallbackStart: number,
  fallbackEnd: number,
): SourceTextRange {
  if (range !== undefined) {
    return range;
  }
  return { start: fallbackStart, end: fallbackEnd };
}
