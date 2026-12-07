import { buildSectionsFromHeadings } from './build-sections.js';
import type {
  ParsedDocument,
  ParsedHeadingBlock,
  ParsedLink,
  ParsedParagraphBlock,
  SourceTextRange,
} from './parse-types.js';

/** Texto en línea con enlaces situados respecto a su propio inicio. */
export interface ExtractedRun {
  readonly text: string;
  readonly links: readonly (SourceTextRange & { readonly target: string })[];
}

/**
 * Acumula el texto legible de formatos con marcado o binarios (HTML, DOCX, PDF) y
 * asigna a cada bloque su rango exacto dentro de ese texto ({@link ParsedDocument.text}).
 */
export class ExtractedDocumentBuilder {
  readonly #parts: string[] = [];
  readonly #links: ParsedLink[] = [];
  readonly #headings: ParsedHeadingBlock[] = [];
  #length = 0;
  #blockCount = 0;
  #separator = '';

  get length(): number {
    return this.#length;
  }

  nextBlockId(): string {
    this.#blockCount += 1;
    return `b${String(this.#blockCount)}`;
  }

  /** Separa lo siguiente de lo anterior; entre varias separaciones gana la mayor. */
  separate(separator: string): void {
    if (separator.length > this.#separator.length) {
      this.#separator = separator;
    }
  }

  append(text: string): SourceTextRange {
    if (text !== '' && this.#length > 0) {
      this.#push(this.#separator);
    }
    const start = this.#length;
    if (text !== '') {
      this.#separator = '';
      this.#push(text);
    }
    return { start, end: this.#length };
  }

  /** Añade el texto sin espacios en los extremos y registra sus enlaces. */
  appendRun(
    run: ExtractedRun,
    blockId: string,
  ): { readonly text: string; readonly range: SourceTextRange } {
    const text = run.text.trim();
    const trimmedStart = run.text.length - run.text.trimStart().length;
    const range = this.append(text);
    for (const link of run.links) {
      const start = Math.min(
        Math.max(link.start - trimmedStart, 0),
        text.length,
      );
      const end = Math.max(
        start,
        Math.min(link.end - trimmedStart, text.length),
      );
      const label = text.slice(start, end).trim();
      this.addLink(
        { start: range.start + start, end: range.start + end },
        link.target,
        blockId,
        label === '' ? undefined : label,
      );
    }
    return { text, range };
  }

  addLink(
    range: SourceTextRange,
    target: string,
    blockId?: string | undefined,
    label?: string | undefined,
  ): void {
    this.#links.push({ kind: 'markdown', range, blockId, target, label });
  }

  paragraph(run: ExtractedRun): ParsedParagraphBlock | undefined {
    if (run.text.trim() === '') {
      return undefined;
    }
    const id = this.nextBlockId();
    return { id, kind: 'paragraph', ...this.appendRun(run, id) };
  }

  heading(
    run: ExtractedRun,
    depth: ParsedHeadingBlock['depth'],
  ): ParsedHeadingBlock | undefined {
    if (run.text.trim() === '') {
      return undefined;
    }
    const id = this.nextBlockId();
    const heading: ParsedHeadingBlock = {
      id,
      kind: 'heading',
      depth,
      sectionId: `s${String(this.#headings.length + 1)}`,
      ...this.appendRun(run, id),
    };
    this.#headings.push(heading);
    return heading;
  }

  finish(): Pick<
    ParsedDocument,
    'text' | 'sourceLength' | 'sections' | 'links'
  > {
    return {
      text: this.#parts.join(''),
      sourceLength: this.#length,
      sections: buildSectionsFromHeadings(this.#headings, this.#length),
      links: this.#links,
    };
  }

  #push(text: string): void {
    this.#parts.push(text);
    this.#length += text.length;
  }
}

/** Rango que abarca una secuencia no vacía de bloques consecutivos. */
export function spanOf(
  blocks: readonly { readonly range: SourceTextRange }[],
): SourceTextRange {
  return { start: blocks[0]!.range.start, end: blocks.at(-1)!.range.end };
}
