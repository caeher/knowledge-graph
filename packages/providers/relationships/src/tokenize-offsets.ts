export interface OffsetToken {
  readonly index: number;
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

const TOKEN_PATTERN = /\S+/gu;

export function tokenizeOffsets(text: string): readonly OffsetToken[] {
  return Array.from(text.matchAll(TOKEN_PATTERN), (match, index) => ({
    index,
    start: match.index,
    end: match.index + match[0].length,
    text: match[0],
  }));
}

export interface SentenceSpan {
  readonly start: number;
  readonly end: number;
}

/** Oraciones por `[.!?]` conservando offsets UTF-16. */
export function splitSentences(text: string): readonly SentenceSpan[] {
  const spans: SentenceSpan[] = [];
  let start = 0;
  const pattern = /[.!?]+(?:\s+|$)/gu;
  for (const match of text.matchAll(pattern)) {
    const end = match.index + match[0].length;
    if (end > start) {
      spans.push({ start, end });
    }
    start = end;
  }
  if (start < text.length) {
    spans.push({ start, end: text.length });
  }
  return spans.length > 0 ? spans : [{ start: 0, end: text.length }];
}

export function tokenIndexOverlapping(
  tokens: readonly OffsetToken[],
  start: number,
  end: number,
): number | undefined {
  const token = tokens.find((item) => item.start < end && start < item.end);
  return token?.index;
}
