import type { SourceTextRange } from '@knowledge-graph/contracts';

/** Ubica fragmentos de texto en el HTML fuente avanzando un cursor monótono. */
export class SourceRangeLocator {
  private cursor = 0;

  constructor(private readonly source: string) {}

  locateByText(text: string): SourceTextRange {
    const needle = text.trim();
    if (needle === '') {
      const start = this.cursor;
      return { start, end: start };
    }
    const idx = this.source.indexOf(needle, this.cursor);
    if (idx === -1) {
      const start = this.cursor;
      const end = Math.min(this.source.length, start + needle.length);
      this.cursor = end;
      return { start, end };
    }
    const range = { start: idx, end: idx + needle.length };
    this.cursor = range.end;
    return range;
  }

  locateByHtml(snippet: string): SourceTextRange {
    const needle = snippet.trim();
    if (needle === '') {
      const start = this.cursor;
      return { start, end: start };
    }
    const idx = this.source.indexOf(needle, this.cursor);
    if (idx === -1) {
      return this.locateByText(stripTags(needle));
    }
    const range = { start: idx, end: idx + needle.length };
    this.cursor = range.end;
    return range;
  }
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
