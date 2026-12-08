import {
  GraphModelValidationError,
  normalizeGraphSnapshotInput,
  type GraphMetadataInput,
  type GraphSnapshotInput,
} from '@caeher/knowledge-graph-graph-model';

import {
  KnowledgeGraphValidationError,
  type ValidationIssue,
} from '../errors.js';
import type {
  GraphSnapshotExportPayload,
  GraphSnapshotVectorCollection,
  GraphSnapshotVectorRecord,
} from './serialization-types.js';

export type RawRecord = Readonly<Record<string, unknown>>;

export function invalidSnapshot(
  path: string,
  reason: string,
): KnowledgeGraphValidationError {
  return new KnowledgeGraphValidationError([{ path, reason }]);
}

export function isSnapshotRecord(value: unknown): value is RawRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readList(
  payload: RawRecord,
  field: string,
  requiredStrings: readonly string[],
  issues: ValidationIssue[],
): readonly RawRecord[] {
  const list = payload[field] ?? [];
  if (!Array.isArray(list)) {
    issues.push({ path: `payload.${field}`, reason: 'Expected an array.' });
    return [];
  }
  for (const [index, item] of list.entries()) {
    const path = `payload.${field}[${String(index)}]`;
    if (!isSnapshotRecord(item)) {
      issues.push({ path, reason: 'Expected an object.' });
      continue;
    }
    for (const key of requiredStrings) {
      if (typeof item[key] !== 'string') {
        issues.push({ path: `${path}.${key}`, reason: 'Expected a string.' });
      }
    }
  }
  return list as readonly RawRecord[];
}

function readVectors(
  payload: RawRecord,
  issues: ValidationIssue[],
): readonly GraphSnapshotVectorRecord[] {
  const vectors = readList(payload, 'vectors', ['collection', 'id'], issues);
  return vectors.map((item, index) => {
    const vector: unknown = isSnapshotRecord(item) ? item['vector'] : undefined;
    if (!Array.isArray(vector) || !vector.every((v) => Number.isFinite(v))) {
      issues.push({
        path: `payload.vectors[${String(index)}].vector`,
        reason: 'Expected an array of finite numbers.',
      });
    }
    return {
      ...item,
      metadata: item?.['metadata'] ?? {},
    } as unknown as GraphSnapshotVectorRecord;
  });
}

/** Valida la estructura del archivo y completa los valores predeterminados del modelo. */
export function normalizeSnapshotPayload(
  raw: unknown,
): GraphSnapshotExportPayload {
  if (!isSnapshotRecord(raw)) {
    throw invalidSnapshot(
      'payload',
      'Snapshot file payload must be an object.',
    );
  }
  const issues: ValidationIssue[] = [];
  const nodes = readList(raw, 'nodes', ['id', 'type', 'label'], issues);
  const edges = readList(
    raw,
    'edges',
    ['id', 'source', 'target', 'type'],
    issues,
  );
  const communities = readList(raw, 'communities', ['id'], issues);
  const vectors = readVectors(raw, issues);
  const vectorCollections = readList(
    raw,
    'vectorCollections',
    ['name'],
    issues,
  );
  for (const [index, collection] of vectorCollections.entries()) {
    if (
      isSnapshotRecord(collection) &&
      !isSnapshotRecord(collection['vectorSpace'])
    ) {
      issues.push({
        path: `payload.vectorCollections[${String(index)}].vectorSpace`,
        reason: 'Expected an object.',
      });
    }
  }
  const metadata = raw['metadata'] ?? {};
  if (!isSnapshotRecord(metadata)) {
    issues.push({ path: 'payload.metadata', reason: 'Expected an object.' });
  }
  if (issues.length > 0) {
    throw new KnowledgeGraphValidationError(issues);
  }

  try {
    const normalized = normalizeGraphSnapshotInput({
      metadata: metadata as GraphMetadataInput,
      nodes,
      edges,
      communities,
    } as unknown as GraphSnapshotInput);
    return {
      ...normalized,
      ...(isSnapshotRecord(raw['metrics'])
        ? {
            metrics: raw['metrics'] as unknown as NonNullable<
              GraphSnapshotExportPayload['metrics']
            >,
          }
        : {}),
      ...(vectorCollections.length > 0
        ? {
            vectorCollections:
              vectorCollections as unknown as readonly GraphSnapshotVectorCollection[],
          }
        : {}),
      ...(vectors.length > 0 ? { vectors } : {}),
    };
  } catch (error) {
    if (error instanceof GraphModelValidationError) {
      throw invalidSnapshot(`payload.${error.field}`, error.message);
    }
    if (error instanceof TypeError) {
      throw invalidSnapshot(
        'payload',
        `Snapshot contains malformed entities: ${error.message}`,
      );
    }
    throw error;
  }
}
