import type { GraphEdge, GraphNode } from '@caeher/knowledge-graph-graph-model';

import type {
  GraphSnapshotExportPayload,
  GraphSnapshotIncludeOptions,
  SerializationExportResult,
  SerializationFormat,
  SerializationFormatDescriptor,
} from './serialization-types.js';
import { KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION } from './serialization-types.js';

export const JSON_SNAPSHOT_FORMAT_DESCRIPTOR = {
  format: 'json',
  mediaType: 'application/vnd.knowledge-graph.snapshot+json',
  supportsStreaming: false,
  // Las métricas se exportan como referencia; el motor las recalcula al importar.
  lostOnRoundTrip: ['metrics'],
} as const satisfies SerializationFormatDescriptor;

export const JSONL_SNAPSHOT_FORMAT_DESCRIPTOR = {
  format: 'jsonl',
  mediaType: 'application/x-ndjson',
  supportsStreaming: true,
  // Las métricas se exportan como referencia; el motor las recalcula al importar.
  lostOnRoundTrip: ['metrics'],
} as const satisfies SerializationFormatDescriptor;

function applyIncludeOptions(
  snapshot: GraphSnapshotExportPayload,
  include: GraphSnapshotIncludeOptions | undefined,
): GraphSnapshotExportPayload {
  const provenanceEnabled = include?.provenance !== false;
  const nodes: GraphNode[] = provenanceEnabled
    ? [...snapshot.nodes]
    : snapshot.nodes.map((node) => ({ ...node, provenance: [] }));
  const edges: GraphEdge[] = provenanceEnabled
    ? [...snapshot.edges]
    : snapshot.edges.map((edge) => ({ ...edge, provenance: [] }));

  const communities =
    include?.communities === false ? [] : [...snapshot.communities];

  let payload: GraphSnapshotExportPayload = {
    metadata: snapshot.metadata,
    nodes,
    edges,
    communities,
  };

  if (include?.metrics === true && snapshot.metrics !== undefined) {
    payload = { ...payload, metrics: snapshot.metrics };
  }
  if (include?.vectors === true && snapshot.vectors !== undefined) {
    payload = {
      ...payload,
      ...(snapshot.vectorCollections === undefined
        ? {}
        : { vectorCollections: [...snapshot.vectorCollections] }),
      vectors: [...snapshot.vectors],
    };
  }
  return payload;
}

export function buildVersionedSnapshotDocument(
  snapshot: GraphSnapshotExportPayload,
  format: SerializationFormat,
  exportedAt: string,
): {
  readonly fileVersion: typeof KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION;
  readonly format: SerializationFormat;
  readonly exportedAt: string;
  readonly payload: GraphSnapshotExportPayload;
} {
  return {
    fileVersion: KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION,
    format,
    exportedAt,
    payload: snapshot,
  };
}

export function exportSnapshotToJson(
  snapshot: GraphSnapshotExportPayload,
  options?: {
    readonly include?: GraphSnapshotIncludeOptions | undefined;
    readonly exportedAt?: string | undefined;
  },
): SerializationExportResult {
  const exportedAt = options?.exportedAt ?? new Date().toISOString();
  const payload = applyIncludeOptions(snapshot, options?.include);
  const document = buildVersionedSnapshotDocument(payload, 'json', exportedAt);
  return {
    format: 'json',
    snapshot: payload,
    body: `${JSON.stringify(document)}\n`,
  };
}

async function* exportSnapshotToJsonlLines(
  snapshot: GraphSnapshotExportPayload,
  exportedAt: string,
): AsyncGenerator<string> {
  yield `${JSON.stringify({
    record: 'header',
    fileVersion: KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION,
    format: 'jsonl',
    exportedAt,
    graphSchemaVersion: snapshot.metadata.schemaVersion,
    metadata: snapshot.metadata,
  })}\n`;

  for (const node of snapshot.nodes) {
    yield `${JSON.stringify({ record: 'node', value: node })}\n`;
  }
  for (const edge of snapshot.edges) {
    yield `${JSON.stringify({ record: 'edge', value: edge })}\n`;
  }
  for (const community of snapshot.communities) {
    yield `${JSON.stringify({ record: 'community', value: community })}\n`;
  }
  if (snapshot.metrics !== undefined) {
    yield `${JSON.stringify({ record: 'metrics', value: snapshot.metrics })}\n`;
  }
  for (const collection of snapshot.vectorCollections ?? []) {
    yield `${JSON.stringify({ record: 'vector-collection', value: collection })}\n`;
  }
  if (snapshot.vectors !== undefined) {
    for (const vector of snapshot.vectors) {
      yield `${JSON.stringify({ record: 'vector', value: vector })}\n`;
    }
  }
  yield `${JSON.stringify({
    record: 'footer',
    nodeCount: snapshot.nodes.length,
    edgeCount: snapshot.edges.length,
    communityCount: snapshot.communities.length,
    vectorCount: snapshot.vectors?.length ?? 0,
  })}\n`;
}

export function exportSnapshotToJsonl(
  snapshot: GraphSnapshotExportPayload,
  options?: {
    readonly include?: GraphSnapshotIncludeOptions | undefined;
    readonly exportedAt?: string | undefined;
  },
): SerializationExportResult {
  const exportedAt = options?.exportedAt ?? new Date().toISOString();
  const payload = applyIncludeOptions(snapshot, options?.include);
  return {
    format: 'jsonl',
    snapshot: payload,
    body: exportSnapshotToJsonlLines(payload, exportedAt),
  };
}

export function resolveSerializationExport(
  snapshot: GraphSnapshotExportPayload,
  format: SerializationFormat,
  options?: {
    readonly include?: GraphSnapshotIncludeOptions | undefined;
    readonly exportedAt?: string | undefined;
  },
): SerializationExportResult {
  switch (format) {
    case 'json':
      return exportSnapshotToJson(snapshot, options);
    case 'jsonl':
      return exportSnapshotToJsonl(snapshot, options);
    default: {
      const _exhaustive: never = format;
      return _exhaustive;
    }
  }
}
