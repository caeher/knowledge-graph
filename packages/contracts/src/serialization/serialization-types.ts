import type {
  Community,
  GraphEdge,
  GraphMetadata,
  GraphNode,
  JsonObject,
} from '@caeher/knowledge-graph-graph-model';

import type { GraphStorageMetrics } from '../graph-storage/graph-storage-types.js';
import type { VectorCollectionVectorSpace } from '../vector-storage/vector-storage-types.js';

/** Versión actual del sobre de archivo JSON/JSONL (distinta del esquema del grafo). */
export const KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION = 1 as const;

export type KnowledgeGraphSnapshotFileVersion =
  typeof KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION;

export const BUILTIN_SERIALIZATION_FORMATS = ['json', 'jsonl'] as const;

export type SerializationFormat =
  (typeof BUILTIN_SERIALIZATION_FORMATS)[number];

/** Aspectos que un formato puede omitir al exportar. */
export type SerializationLossKind =
  'communities' | 'metrics' | 'provenance' | 'vectors' | 'streaming-metadata';

export interface SerializationFormatDescriptor {
  readonly format: SerializationFormat;
  readonly mediaType: string;
  readonly supportsStreaming: boolean;
  /** Información que este formato no persiste o no restaura. */
  readonly lostOnRoundTrip: readonly SerializationLossKind[];
}

export type GraphImportMode = 'replace' | 'merge' | 'fail-on-conflict';

export interface GraphSnapshotIncludeOptions {
  readonly communities?: boolean | undefined;
  readonly metrics?: boolean | undefined;
  /** Si es `false`, los nodos y relaciones exportados no incluyen procedencia. */
  readonly provenance?: boolean | undefined;
  readonly vectors?: boolean | undefined;
}

export interface GraphSnapshotVectorRecord {
  readonly collection: string;
  readonly id: string;
  readonly vector: readonly number[];
  readonly metadata: JsonObject;
}

/** Espacio de una colección exportada, necesario para recrearla al importar. */
export interface GraphSnapshotVectorCollection {
  readonly name: string;
  readonly vectorSpace: VectorCollectionVectorSpace;
}

/** Carga útil versionada lista para serializar o persistir. */
export interface GraphSnapshotExportPayload {
  readonly metadata: GraphMetadata;
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly communities: readonly Community[];
  readonly metrics?: GraphStorageMetrics | undefined;
  readonly vectorCollections?:
    readonly GraphSnapshotVectorCollection[] | undefined;
  readonly vectors?: readonly GraphSnapshotVectorRecord[] | undefined;
}

export interface VersionedSnapshotFileV1 {
  readonly fileVersion: KnowledgeGraphSnapshotFileVersion;
  readonly format: SerializationFormat;
  readonly exportedAt: string;
  readonly payload: GraphSnapshotExportPayload;
}

export type GraphExportBody = string | AsyncIterable<string>;

export interface SerializationExportResult {
  readonly format: SerializationFormat;
  readonly snapshot: GraphSnapshotExportPayload;
  readonly body: GraphExportBody;
}

export interface SerializationImportResult {
  readonly snapshot: GraphSnapshotExportPayload;
  readonly detectedFormat: SerializationFormat;
}
