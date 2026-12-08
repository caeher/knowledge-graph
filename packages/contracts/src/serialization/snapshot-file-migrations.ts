import type { JsonObject } from '@caeher/knowledge-graph-graph-model';

import { KnowledgeGraphValidationError } from '../errors.js';
import { normalizeSnapshotPayload } from './snapshot-payload.js';
import {
  KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION,
  type KnowledgeGraphSnapshotFileVersion,
  type VersionedSnapshotFileV1,
} from './serialization-types.js';

export interface SnapshotFileMigrationStep {
  readonly from: number;
  readonly to: number;
  migrate(document: JsonObject): JsonObject;
}

/** Cadena de migraciones entre versiones de archivo; vacía mientras solo exista la v1. */
export const SNAPSHOT_FILE_MIGRATION_CHAIN: readonly SnapshotFileMigrationStep[] =
  [];

/** Devuelve la versión si esta biblioteca puede leerla; rechaza las futuras. */
export function assertSupportedSnapshotFileVersion(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'fileVersion',
        reason:
          'Snapshot file must declare a positive integer fileVersion field.',
      },
    ]);
  }
  if (value > KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'fileVersion',
        reason: `Snapshot file version ${String(value)} is newer than the supported version ${String(KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION)}. Upgrade the library before importing this file.`,
      },
    ]);
  }
  return value;
}

function assertV1Document(
  raw: JsonObject,
): asserts raw is JsonObject & VersionedSnapshotFileV1 {
  if (raw['payload'] === undefined || typeof raw['payload'] !== 'object') {
    throw new KnowledgeGraphValidationError([
      { path: 'payload', reason: 'Snapshot file payload is required.' },
    ]);
  }
  if (
    raw['exportedAt'] !== undefined &&
    typeof raw['exportedAt'] !== 'string'
  ) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'exportedAt',
        reason: 'exportedAt must be a string when present.',
      },
    ]);
  }
  if (raw['format'] !== undefined) {
    if (raw['format'] !== 'json' && raw['format'] !== 'jsonl') {
      throw new KnowledgeGraphValidationError([
        { path: 'format', reason: 'Unsupported snapshot format.' },
      ]);
    }
  }
}

/**
 * Rechaza versiones futuras, aplica migraciones encadenadas y valida el documento v1.
 */
export function parseVersionedSnapshotFile(
  raw: unknown,
): VersionedSnapshotFileV1 {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new KnowledgeGraphValidationError([
      { path: '', reason: 'Snapshot file must be a JSON object.' },
    ]);
  }

  let document: JsonObject = { ...(raw as JsonObject) };
  let version = assertSupportedSnapshotFileVersion(document['fileVersion']);

  while (version < KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION) {
    const step = SNAPSHOT_FILE_MIGRATION_CHAIN.find(
      (entry) => entry.from === version,
    );
    if (step === undefined) {
      throw new KnowledgeGraphValidationError([
        {
          path: 'fileVersion',
          reason: `No migration path from snapshot file version ${String(version)} to ${String(KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION)}.`,
        },
      ]);
    }
    document = step.migrate(document);
    version = step.to;
  }

  assertV1Document(document);
  const fileVersion = document.fileVersion as KnowledgeGraphSnapshotFileVersion;
  if (fileVersion !== KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'fileVersion',
        reason: `Expected snapshot file version ${String(KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION)} after migrations.`,
      },
    ]);
  }

  return {
    fileVersion,
    format: document.format === 'jsonl' ? 'jsonl' : 'json',
    exportedAt:
      typeof document.exportedAt === 'string'
        ? document.exportedAt
        : new Date(0).toISOString(),
    payload: normalizeSnapshotPayload(document.payload),
  };
}
