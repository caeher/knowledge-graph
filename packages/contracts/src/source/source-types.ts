import type { JsonObject } from '@caeher/knowledge-graph-graph-model';

/** Origen declarativo de un documento ingerido. */
export interface SourceDocumentOrigin {
  readonly uri: string;
  readonly relativePath?: string | undefined;
  readonly sourceProvider?: string | undefined;
}

/** Entrada de listado expuesta por un {@link SourceProvider}. */
export interface SourceListingEntry {
  /** Identificador opaco para {@link SourceProvider.read}. */
  readonly locator: string;
  readonly uri: string;
  readonly relativePath?: string | undefined;
  readonly mimeType?: string | undefined;
  readonly byteLength?: number | undefined;
  readonly modifiedAt?: string | undefined;
  readonly checksum?: string | undefined;
  /** Cuando está presente, la ingesta omite la lectura y registra el motivo. */
  readonly skipped?: { readonly reason: string } | undefined;
}

/** Documento materializado listo para registrar en el grafo. */
export interface SourceDocumentPayload {
  readonly content: string;
  readonly mimeType: string;
  readonly byteLength: number;
  readonly checksum: string;
  readonly modifiedAt?: string | undefined;
  readonly encoding?: string | undefined;
  readonly origin: SourceDocumentOrigin;
  readonly title?: string | undefined;
}

/** Documento aportado directamente a {@link GraphIngestInput}. */
export interface IngestDocumentInput {
  readonly content: string;
  readonly origin: SourceDocumentOrigin;
  readonly mimeType?: string | undefined;
  readonly byteLength?: number | undefined;
  readonly checksum?: string | undefined;
  readonly modifiedAt?: string | undefined;
  readonly encoding?: string | undefined;
  readonly title?: string | undefined;
}

/**
 * Forma ergonómica de ingesta: `id` es el identificador del documento y `type`
 * un atajo (`markdown`) o un tipo MIME.
 */
export interface GraphInlineDocumentInput {
  readonly id: string;
  readonly type: string;
  readonly content: string;
  readonly title?: string | undefined;
  readonly mimeType?: string | undefined;
  readonly origin?: SourceDocumentOrigin | undefined;
  readonly encoding?: string | undefined;
}

/** Referencia a un provider `source` registrado por nombre. */
export interface GraphIngestSourceInput {
  readonly source: string;
}

export type GraphIngestInput =
  | GraphInlineDocumentInput
  | IngestDocumentInput
  | readonly IngestDocumentInput[]
  | Iterable<IngestDocumentInput>
  | AsyncIterable<IngestDocumentInput>
  | GraphIngestSourceInput;

export type IngestDocumentStatus =
  'ingested' | 'updated' | 'unchanged' | 'skipped' | 'failed';

export interface GraphIngestReportEntry {
  readonly documentId: string;
  readonly origin: SourceDocumentOrigin;
  readonly checksum?: string | undefined;
  readonly status: IngestDocumentStatus;
  readonly reason?: string | undefined;
}

export interface GraphIngestReport {
  readonly ingested: number;
  readonly updated: number;
  readonly unchanged: number;
  readonly skipped: number;
  readonly failed: number;
  readonly entries: readonly GraphIngestReportEntry[];
}

export interface GraphIngestOptions {
  readonly signal?: AbortSignal | undefined;
  readonly executionId?: string | undefined;
}

/** Metadatos opcionales almacenados junto al registro del documento. */
export interface IngestDocumentRegistryMetadata {
  readonly status: IngestDocumentStatus;
  readonly encoding?: string | undefined;
  readonly extra?: JsonObject | undefined;
}
