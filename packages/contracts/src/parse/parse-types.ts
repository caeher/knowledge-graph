import type { JsonObject } from '@caeher/knowledge-graph-graph-model';

import type { SourceDocumentOrigin } from '../source/source-types.js';

/**
 * Intervalo semiabierto `[start, end)` en unidades UTF-16 del texto fuente original.
 */
export interface SourceTextRange {
  readonly start: number;
  readonly end: number;
}

export type ParsedBlockKind =
  | 'paragraph'
  | 'heading'
  | 'code_block'
  | 'blockquote'
  | 'list'
  | 'list_item'
  | 'table'
  | 'table_row'
  | 'table_cell'
  | 'thematic_break'
  | 'html';

export interface ParsedBlockBase {
  readonly id: string;
  readonly kind: ParsedBlockKind;
  readonly range: SourceTextRange;
}

export interface ParsedParagraphBlock extends ParsedBlockBase {
  readonly kind: 'paragraph';
  readonly text: string;
}

export interface ParsedHeadingBlock extends ParsedBlockBase {
  readonly kind: 'heading';
  readonly depth: 1 | 2 | 3 | 4 | 5 | 6;
  readonly text: string;
  readonly sectionId: string;
}

export interface ParsedCodeBlock extends ParsedBlockBase {
  readonly kind: 'code_block';
  readonly lang?: string | undefined;
  readonly value: string;
}

export interface ParsedBlockquoteBlock extends ParsedBlockBase {
  readonly kind: 'blockquote';
  readonly children: readonly ParsedBlock[];
}

export interface ParsedListBlock extends ParsedBlockBase {
  readonly kind: 'list';
  readonly ordered: boolean;
  readonly children: readonly ParsedListItemBlock[];
}

export interface ParsedListItemBlock extends ParsedBlockBase {
  readonly kind: 'list_item';
  readonly children: readonly ParsedBlock[];
}

export interface ParsedTableBlock extends ParsedBlockBase {
  readonly kind: 'table';
  readonly align?: readonly ('left' | 'right' | 'center' | null)[] | undefined;
  readonly children: readonly ParsedTableRowBlock[];
}

export interface ParsedTableRowBlock extends ParsedBlockBase {
  readonly kind: 'table_row';
  readonly children: readonly ParsedTableCellBlock[];
}

export interface ParsedTableCellBlock extends ParsedBlockBase {
  readonly kind: 'table_cell';
  readonly text: string;
}

export interface ParsedThematicBreakBlock extends ParsedBlockBase {
  readonly kind: 'thematic_break';
}

export interface ParsedHtmlBlock extends ParsedBlockBase {
  readonly kind: 'html';
  readonly value: string;
}

export type ParsedBlock =
  | ParsedParagraphBlock
  | ParsedHeadingBlock
  | ParsedCodeBlock
  | ParsedBlockquoteBlock
  | ParsedListBlock
  | ParsedListItemBlock
  | ParsedTableBlock
  | ParsedTableRowBlock
  | ParsedTableCellBlock
  | ParsedThematicBreakBlock
  | ParsedHtmlBlock;

export interface ParsedSection {
  readonly id: string;
  readonly title: string;
  readonly level: number;
  readonly headingBlockId: string;
  readonly range: SourceTextRange;
  readonly parentId?: string | undefined;
  readonly childIds: readonly string[];
}

export type ParsedLinkKind = 'markdown' | 'wikilink' | 'embed';

export interface ParsedLink {
  readonly kind: ParsedLinkKind;
  readonly range: SourceTextRange;
  readonly blockId?: string | undefined;
  /** Destino del enlace (URL absoluta/relativa o nombre de nota en wikilinks). */
  readonly target: string;
  readonly label?: string | undefined;
  readonly heading?: string | undefined;
  readonly blockRef?: string | undefined;
}

export interface ParsedTag {
  readonly range: SourceTextRange;
  readonly blockId?: string | undefined;
  /** Ruta sin `#`, p. ej. `tema` o `tema/subtema`. */
  readonly path: string;
}

export interface ParseWarning {
  readonly code: string;
  readonly message: string;
  readonly range?: SourceTextRange | undefined;
}

export interface ParsedDocumentMetadata {
  readonly title?: string | undefined;
  readonly aliases?: readonly string[] | undefined;
  readonly frontmatter?: JsonObject | undefined;
  readonly mimeType?: string | undefined;
  readonly encoding?: string | undefined;
}

export interface ParsedDocument {
  /**
   * Texto legible extraído, al que se refieren los rangos cuando la fuente es binaria o
   * contiene marcado que no debe analizarse (PDF, DOCX, HTML). Si falta, los rangos se
   * refieren al contenido original.
   */
  readonly text?: string | undefined;
  /** Longitud del texto al que se refieren los rangos. */
  readonly sourceLength: number;
  readonly metadata: ParsedDocumentMetadata;
  readonly blocks: readonly ParsedBlock[];
  readonly sections: readonly ParsedSection[];
  readonly links: readonly ParsedLink[];
  readonly tags: readonly ParsedTag[];
}

export interface ParseDocumentInput {
  readonly content: string;
  readonly mimeType?: string | undefined;
  readonly fileExtension?: string | undefined;
  readonly title?: string | undefined;
  readonly origin?: SourceDocumentOrigin | undefined;
  readonly encoding?: string | undefined;
}

export interface ParseDocumentOptions {
  /** Nombre del provider parser registrado; tiene prioridad sobre MIME y extensión. */
  readonly parser?: string | undefined;
}

export interface ParseDocumentResult {
  readonly document: ParsedDocument;
  readonly warnings: readonly ParseWarning[];
}
