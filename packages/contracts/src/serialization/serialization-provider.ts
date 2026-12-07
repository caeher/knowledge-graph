import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';
import type {
  GraphSnapshotExportPayload,
  GraphSnapshotIncludeOptions,
  SerializationExportResult,
  SerializationFormat,
  SerializationFormatDescriptor,
  SerializationImportResult,
} from './serialization-types.js';

export interface SerializationExportRequest {
  readonly snapshot: GraphSnapshotExportPayload;
  readonly format: SerializationFormat;
  readonly include?: GraphSnapshotIncludeOptions | undefined;
}

export type SerializationImportSource =
  string | readonly string[] | AsyncIterable<string>;

export interface SerializationImportRequest {
  readonly source: SerializationImportSource;
  readonly format?: SerializationFormat | undefined;
}

/**
 * Contrato portable de serialización de grafos (JSON versionado, JSON Lines, etc.).
 */
export interface SerializationProvider extends Provider<'serialization'> {
  readonly formats: readonly SerializationFormatDescriptor[];

  export(
    request: SerializationExportRequest,
    ctx: ProcessingContext,
  ): Promise<SerializationExportResult>;

  import(
    request: SerializationImportRequest,
    ctx: ProcessingContext,
  ): Promise<SerializationImportResult>;
}
