import type {
  GraphIngestSourceInput,
  SourceDocumentOrigin,
} from '@knowledge-graph/contracts';
import type { OrphanNodePolicy } from './orphan-node-policy.js';

export type GraphSyncSource = string | GraphIngestSourceInput;

export type GraphSyncChangeKind =
  | 'added'
  | 'updated'
  | 'removed'
  | 'unchanged'
  | 'moved'
  | 'failed';

export interface GraphSyncEntry {
  readonly documentId: string;
  readonly origin: SourceDocumentOrigin;
  readonly change: GraphSyncChangeKind;
  readonly checksum?: string | undefined;
  readonly previousDocumentId?: string | undefined;
  readonly reason?: string | undefined;
}

export interface GraphSyncOptions {
  readonly signal?: AbortSignal | undefined;
  readonly executionId?: string | undefined;
  /** Clasifica los cambios sin escribir ni emitir eventos. */
  readonly dryRun?: boolean | undefined;
  readonly orphanNodes?: OrphanNodePolicy | undefined;
}

export interface GraphSyncReport {
  readonly dryRun: boolean;
  /** `false` si el listado falló a medias: no se interpretan ausencias como bajas. */
  readonly listingComplete: boolean;
  readonly added: number;
  readonly updated: number;
  readonly removed: number;
  readonly unchanged: number;
  readonly moved: number;
  readonly failed: number;
  readonly entries: readonly GraphSyncEntry[];
}
