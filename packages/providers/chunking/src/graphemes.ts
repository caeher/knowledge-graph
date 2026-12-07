const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Consultas de límites de grafema (emojis, letras con marcas, `\r\n`) sobre un texto. */
export class GraphemeIndex {
  readonly #segments: Intl.Segments;
  readonly #length: number;

  constructor(readonly text: string) {
    this.#segments = segmenter.segment(text);
    this.#length = text.length;
  }

  isBoundary(index: number): boolean {
    return (
      index <= 0 ||
      index >= this.#length ||
      this.#segments.containing(index)?.index === index
    );
  }

  /** Límites estrictamente interiores a `[start, end)`; ambos extremos deben serlo. */
  within(start: number, end: number): number[] {
    const cuts: number[] = [];
    for (const { index } of segmenter.segment(this.text.slice(start, end))) {
      if (index > 0) {
        cuts.push(start + index);
      }
    }
    return cuts;
  }
}

export function* iterateGraphemes(
  text: string,
): Generator<{ readonly grapheme: string; readonly index: number }> {
  for (const { segment, index } of segmenter.segment(text)) {
    yield { grapheme: segment, index };
  }
}
