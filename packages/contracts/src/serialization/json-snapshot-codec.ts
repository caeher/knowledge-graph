import {
  normalizeGraphSnapshotInput,
  type Community,
  type GraphEdge,
  type GraphNode,
} from '@knowledge-graph/graph-model';

import { KnowledgeGraphValidationError } from '../errors.js';
import type { SerializationImportSource } from './serialization-provider.js';
import { parseVersionedSnapshotFile } from './snapshot-file-migrations.js';
import type {
  GraphSnapshotExportPayload,
  GraphSnapshotIncludeOptions,
  GraphSnapshotVectorRecord,
  SerializationExportResult,
  SerializationFormat,
  SerializationFormatDescriptor,
  SerializationImportResult,
} from './serialization-types.js';
import {
  BUILTIN_SERIALIZATION_FORMATS,
  KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION,
} from './serialization-types.js';

export const JSON_SNAPSHOT_FORMAT_DESCRIPTOR = {
  format: 'json',
  mediaType: 'application/vnd.knowledge-graph.snapshot+json',
  supportsStreaming: false,
  lostOnRoundTrip: ['streaming-metadata'],
} as const satisfies SerializationFormatDescriptor;

export const JSONL_SNAPSHOT_FORMAT_DESCRIPTOR = {
  format: 'jsonl',
  mediaType: 'application/x-ndjson',
  supportsStreaming: true,
  lostOnRoundTrip: ['streaming-metadata'],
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
    payload = { ...payload, vectors: [...snapshot.vectors] };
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

function parseJsonImportSource(source: string): unknown {
  try {
    return JSON.parse(source) as unknown;
  } catch {
    throw new KnowledgeGraphValidationError([
      { path: '', reason: 'Snapshot JSON is not valid JSON.' },
    ]);
  }
}

async function readJsonlLines(
  source: SerializationImportSource,
): Promise<string[]> {
  if (typeof source === 'string') {
    return source
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  }
  if (Array.isArray(source)) {
    return source.map((line) => line.trim()).filter((line) => line.length > 0);
  }
  const lines: string[] = [];
  for await (const chunk of source) {
    const trimmed = chunk.trim();
    if (trimmed.length > 0) {
      lines.push(trimmed);
    }
  }
  return lines;
}

interface JsonlSnapshotHeader {
  readonly fileVersion?: number;
  readonly exportedAt?: string;
  readonly graphSchemaVersion?: string;
}

function importSnapshotFromJsonlLines(
  lines: readonly string[],
): GraphSnapshotExportPayload {
  if (lines.length === 0) {
    throw new KnowledgeGraphValidationError([
      { path: '', reason: 'JSON Lines snapshot is empty.' },
    ]);
  }

  let header: JsonlSnapshotHeader | undefined;
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const communities: Community[] = [];
  let metrics: GraphSnapshotExportPayload['metrics'];
  const vectors: GraphSnapshotVectorRecord[] = [];

  for (const [index, line] of lines.entries()) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line) as unknown;
    } catch {
      throw new KnowledgeGraphValidationError([
        {
          path: `line:${String(index + 1)}`,
          reason: 'JSON Lines snapshot contains invalid JSON.',
        },
      ]);
    }
    if (
      parsed === null ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed)
    ) {
      throw new KnowledgeGraphValidationError([
        {
          path: `line:${String(index + 1)}`,
          reason: 'Each JSON Lines record must be an object.',
        },
      ]);
    }
    const record = parsed as { record?: string; value?: unknown };
    switch (record.record) {
      case 'header':
        header = parsed as JsonlSnapshotHeader;
        break;
      case 'node':
        nodes.push(record.value as GraphNode);
        break;
      case 'edge':
        edges.push(record.value as GraphEdge);
        break;
      case 'community':
        communities.push(record.value as Community);
        break;
      case 'metrics':
        metrics = record.value as GraphSnapshotExportPayload['metrics'];
        break;
      case 'vector':
        vectors.push(record.value as GraphSnapshotVectorRecord);
        break;
      case 'footer':
        break;
      default:
        throw new KnowledgeGraphValidationError([
          {
            path: `line:${String(index + 1)}`,
            reason: 'Unknown JSON Lines snapshot record type.',
          },
        ]);
    }
  }

  if (header === undefined || header.fileVersion === undefined) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'header',
        reason: 'JSON Lines snapshot must start with a header record.',
      },
    ]);
  }
  if (header.fileVersion > KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'fileVersion',
        reason: `Snapshot file version ${String(header.fileVersion)} is newer than the supported version ${String(KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION)}. Upgrade the library before importing this file.`,
      },
    ]);
  }

  const metadata: {
    schemaVersion?: string;
    createdAt?: string;
    updatedAt?: string;
  } = {};
  if (header.graphSchemaVersion !== undefined) {
    metadata.schemaVersion = header.graphSchemaVersion;
  }
  if (header.exportedAt !== undefined) {
    metadata.createdAt = header.exportedAt;
    metadata.updatedAt = header.exportedAt;
  }

  const normalized = normalizeGraphSnapshotInput({
    metadata,
    nodes,
    edges,
    communities,
  });

  const payload: GraphSnapshotExportPayload = {
    metadata: normalized.metadata,
    nodes: normalized.nodes,
    edges: normalized.edges,
    communities: normalized.communities,
  };
  if (metrics !== undefined) {
    return { ...payload, metrics };
  }
  if (vectors.length > 0) {
    return { ...payload, vectors };
  }
  return payload;
}

export async function importSnapshotFromSource(
  source: SerializationImportSource,
  format?: SerializationFormat,
): Promise<SerializationImportResult> {
  const detected =
    format ??
    (typeof source === 'string' && source.trimStart().startsWith('{')
      ? 'json'
      : 'jsonl');

  if (!BUILTIN_SERIALIZATION_FORMATS.includes(detected)) {
    throw new KnowledgeGraphValidationError([
      { path: 'format', reason: 'Unsupported snapshot import format.' },
    ]);
  }

  if (detected === 'json') {
    if (typeof source !== 'string') {
      throw new KnowledgeGraphValidationError([
        {
          path: 'source',
          reason: 'JSON snapshot import requires a string body.',
        },
      ]);
    }
    const parsed = parseVersionedSnapshotFile(parseJsonImportSource(source));
    return {
      snapshot: parsed.payload,
      detectedFormat: 'json',
    };
  }

  const lines = await readJsonlLines(source);
  return {
    snapshot: importSnapshotFromJsonlLines(lines),
    detectedFormat: 'jsonl',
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
