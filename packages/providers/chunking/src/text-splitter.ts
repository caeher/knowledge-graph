import type {
  ParsedBlock,
  ParsedDocument,
  SourceTextRange,
} from '@caeher/knowledge-graph-contracts';

import { GraphemeIndex } from './graphemes.js';
import type { TokenCounter } from './token-counter.js';

export interface SplitOptions {
  readonly maxTokens: number;
  readonly overlapTokens: number;
  readonly tokenCounter: TokenCounter;
}

/** Niveles de corte, del más grueso al más fino. */
const LEVELS = ['section', 'block', 'nested', 'sentence', 'word'] as const;
type CutLevel = (typeof LEVELS)[number] | 'grapheme';

const SENTENCE_END =
  /[.!?…]+["'”’»)\]]*\s+|[。！？]+["'”’»)\]」』]*\s*|\n[^\S\n]*\n\s*/gu;
const WORD_END = /\s+/gu;

/**
 * Divide el texto original en intervalos contiguos que respetan el tamaño máximo.
 *
 * Trabaja directamente con posiciones del original: así el tamaño medido es el del chunk
 * que se entrega y ningún contenido se pierde al convertir posiciones. Nunca corta un
 * grafema, ni un bloque de código o una tabla que quepan enteros.
 */
export class TextSplitter {
  readonly #text: string;
  readonly #graphemes: GraphemeIndex;
  readonly #options: SplitOptions;
  readonly #overlap: number;
  readonly #structure: Record<'section' | 'block' | 'nested', number[]>;
  /** Bloques indivisibles, ordenados y sin solapes. */
  readonly #atomics: readonly SourceTextRange[];

  constructor(text: string, parsed: ParsedDocument, options: SplitOptions) {
    this.#text = text;
    this.#graphemes = new GraphemeIndex(text);
    this.#options = options;
    this.#overlap = Math.min(
      options.overlapTokens,
      Math.floor(options.maxTokens / 2),
    );

    const section = parsed.sections.map((item) => item.range.start);
    const block: number[] = [];
    const nested: number[] = [];
    const atomics: SourceTextRange[] = [];
    const visit = (item: ParsedBlock, depth: number): void => {
      (depth === 0 ? block : nested).push(item.range.start, item.range.end);
      if (
        (item.kind === 'code_block' || item.kind === 'table') &&
        this.fits(item.range.start, item.range.end)
      ) {
        atomics.push(item.range);
        return;
      }
      if ('children' in item) {
        for (const child of item.children) {
          visit(child, depth + 1);
        }
      }
    };
    for (const item of parsed.blocks) {
      visit(item, 0);
    }
    this.#atomics = atomics
      .sort((left, right) => left.start - right.start)
      .filter(
        (range, index, all) =>
          index === 0 || range.start >= all[index - 1]!.end,
      );
    this.#structure = {
      section: this.#validCuts(section),
      block: this.#validCuts(block),
      nested: this.#validCuts(nested),
    };
  }

  /** Cabe sin contar los espacios de los extremos, que no se entregan. */
  fits(start: number, end: number, limit = this.#options.maxTokens): boolean {
    return this.count(start, end) <= limit;
  }

  count(start: number, end: number): number {
    const range = this.trim(start, end);
    return range.end <= range.start
      ? 0
      : this.#options.tokenCounter.count(
          this.#text.slice(range.start, range.end),
        );
  }

  /** Quita los espacios de los extremos sin separar una marca de su base. */
  trim(start: number, end: number): SourceTextRange {
    let from = start;
    let to = end;
    while (from < to && /\s/u.test(this.#text[from]!)) {
      from += 1;
    }
    while (to > from && /\s/u.test(this.#text[to - 1]!)) {
      to -= 1;
    }
    if (from === to) {
      return { start, end: start };
    }
    while (from > start && !this.#graphemes.isBoundary(from)) {
      from -= 1;
    }
    while (to < end && !this.#graphemes.isBoundary(to)) {
      to += 1;
    }
    return { start: from, end: to };
  }

  /** Oraciones contiguas; los límites de bloque también separan. */
  sentences(): readonly SourceTextRange[] {
    const end = this.#text.length;
    const cuts = new Set([
      ...this.#structure.block,
      ...this.#structure.nested,
      ...this.#cuts('sentence', 0, end),
    ]);
    return toRanges(
      0,
      end,
      [...cuts].sort((left, right) => left - right),
    ).filter((range) => this.trim(range.start, range.end).end > range.start);
  }

  recursive(start = 0, end = this.#text.length): readonly SourceTextRange[] {
    const pieces: SourceTextRange[] = [];
    this.#split(start, end, 0, pieces);
    return this.#finish(pieces, 'word');
  }

  fixed(): readonly SourceTextRange[] {
    const end = this.#text.length;
    const pieces: SourceTextRange[] = [];
    if (this.fits(0, end)) {
      pieces.push({ start: 0, end });
    } else {
      this.#split(0, end, LEVELS.length, pieces);
    }
    return this.#finish(pieces, 'grapheme');
  }

  #split(
    start: number,
    end: number,
    levelIndex: number,
    output: SourceTextRange[],
  ): void {
    if (this.fits(start, end)) {
      output.push({ start, end });
      return;
    }
    const level: CutLevel = LEVELS[levelIndex] ?? 'grapheme';
    const cuts = this.#cuts(level, start, end);
    if (cuts.length === 0) {
      if (level === 'grapheme') {
        // Un único grafema mayor que el máximo: partirlo lo corrompería.
        output.push({ start, end });
      } else {
        this.#split(start, end, levelIndex + 1, output);
      }
      return;
    }

    // Se agrupan las partes contiguas mientras quepan dejando sitio al solapamiento.
    const limit = this.#options.maxTokens - this.#overlap;
    const edges = [start, ...cuts, end];
    let first = 0;
    while (first < edges.length - 1) {
      const last = this.#furthestFit(edges, first, limit);
      if (last > first) {
        output.push({ start: edges[first]!, end: edges[last]! });
        first = last;
      } else {
        this.#split(edges[first]!, edges[first + 1]!, levelIndex + 1, output);
        first += 1;
      }
    }
  }

  /** Mayor índice cuyo intervalo desde `first` cabe en `limit`, o `first` si ninguno. */
  #furthestFit(edges: readonly number[], first: number, limit: number): number {
    const fits = (index: number) =>
      this.fits(edges[first]!, edges[index]!, limit);
    let best = first;
    let step = 1;
    while (best + step < edges.length && fits(best + step)) {
      best += step;
      step *= 2;
    }
    for (; step >= 1; step = Math.floor(step / 2)) {
      if (best + step < edges.length && fits(best + step)) {
        best += step;
      }
    }
    return best;
  }

  #finish(
    pieces: readonly SourceTextRange[],
    overlapLevel: CutLevel,
  ): readonly SourceTextRange[] {
    const chunks: SourceTextRange[] = [];
    let previous: SourceTextRange | undefined;
    for (const piece of pieces) {
      if (this.count(piece.start, piece.end) === 0) {
        continue;
      }
      const start =
        previous === undefined
          ? piece.start
          : this.#overlapStart(previous, piece, overlapLevel);
      chunks.push(this.trim(start, piece.end));
      previous = piece;
    }
    return chunks;
  }

  #overlapStart(
    previous: SourceTextRange,
    piece: SourceTextRange,
    level: CutLevel,
  ): number {
    if (this.#overlap === 0) {
      return piece.start;
    }
    const cuts = this.#cuts(level, previous.start, piece.start);
    let low = 0;
    let high = cuts.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      const cut = cuts[middle]!;
      if (
        this.fits(cut, piece.start, this.#overlap) &&
        this.fits(cut, piece.end)
      ) {
        high = middle;
      } else {
        low = middle + 1;
      }
    }
    return cuts[low] ?? piece.start;
  }

  #cuts(level: CutLevel, start: number, end: number): number[] {
    switch (level) {
      case 'section':
      case 'block':
      case 'nested':
        return this.#structure[level].filter((cut) => cut > start && cut < end);
      case 'grapheme':
        return this.#outsideAtomics(this.#graphemes.within(start, end));
      case 'sentence':
      case 'word': {
        const pattern = level === 'sentence' ? SENTENCE_END : WORD_END;
        const cuts = Array.from(
          this.#text.slice(start, end).matchAll(pattern),
          (match) => start + match.index + match[0].length,
        );
        return this.#validCuts(cuts).filter((cut) => cut < end);
      }
    }
  }

  #validCuts(cuts: readonly number[]): number[] {
    const unique = [...new Set(cuts)]
      .filter((cut) => cut > 0 && cut < this.#text.length)
      .sort((left, right) => left - right);
    return this.#outsideAtomics(unique).filter((cut) =>
      this.#graphemes.isBoundary(cut),
    );
  }

  #outsideAtomics(sortedCuts: readonly number[]): number[] {
    let index = 0;
    return sortedCuts.filter((cut) => {
      while (index < this.#atomics.length && this.#atomics[index]!.end <= cut) {
        index += 1;
      }
      const atomic = this.#atomics[index];
      return atomic === undefined || cut <= atomic.start;
    });
  }
}

function toRanges(
  start: number,
  end: number,
  cuts: readonly number[],
): SourceTextRange[] {
  const edges = [start, ...cuts, end];
  return edges
    .slice(1)
    .map((edge, index) => ({ start: edges[index]!, end: edge }));
}
