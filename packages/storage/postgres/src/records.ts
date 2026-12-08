import type {
  GraphDocumentMetadata,
  GraphStorageCommunityRecord,
} from '@caeher/knowledge-graph-contracts';
import type {
  GraphEdge,
  GraphMetadata,
  GraphNode,
  JsonObject,
  JsonValue,
  Provenance,
} from '@caeher/knowledge-graph-graph-model';

export function encodeJson(value: unknown): string {
  return JSON.stringify(value);
}

export function decodeNode(row: Record<string, unknown>): GraphNode {
  const base = {
    id: readString(row, 'id'),
    type: readString(row, 'type'),
    label: readString(row, 'label'),
    aliases: readStringArray(row, 'aliases'),
    weight: readNumber(row, 'weight'),
    properties: readJsonObject(row, 'properties'),
    metadata: readJsonObject(row, 'metadata'),
    provenance: readProvenance(row, 'provenance'),
    createdAt: readString(row, 'created_at'),
    updatedAt: readString(row, 'updated_at'),
  } satisfies Omit<GraphNode, 'content'>;
  const content = row['content'];
  if (typeof content === 'string') {
    return { ...base, content };
  }
  return base;
}

export function decodeEdge(row: Record<string, unknown>): GraphEdge {
  return {
    id: readString(row, 'id'),
    source: readString(row, 'source'),
    target: readString(row, 'target'),
    type: readString(row, 'type'),
    directed: readBoolean(row, 'directed'),
    weight: readNumber(row, 'weight'),
    confidence: readNumber(row, 'confidence'),
    properties: readJsonObject(row, 'properties'),
    metadata: readJsonObject(row, 'metadata'),
    provenance: readProvenance(row, 'provenance'),
    createdAt: readString(row, 'created_at'),
    updatedAt: readString(row, 'updated_at'),
  };
}

export function decodeCommunity(
  row: Record<string, unknown>,
): GraphStorageCommunityRecord {
  const base = {
    id: readString(row, 'id'),
    memberNodeIds: readStringArray(row, 'member_node_ids'),
    properties: readJsonObject(row, 'properties'),
    metadata: readJsonObject(row, 'metadata'),
  } satisfies Omit<GraphStorageCommunityRecord, 'label'>;
  const label = row['label'];
  if (typeof label === 'string') {
    return { ...base, label };
  }
  return base;
}

export function decodeGraphMetadata(
  row: Record<string, unknown>,
): GraphMetadata {
  const base = {
    schemaVersion: readString(row, 'schema_version'),
    createdAt: readString(row, 'created_at'),
    updatedAt: readString(row, 'updated_at'),
    properties: readJsonObject(row, 'properties'),
  } satisfies Omit<GraphMetadata, 'title' | 'description'>;
  let metadata: GraphMetadata = base;
  const title = row['title'];
  if (typeof title === 'string') {
    metadata = { ...metadata, title };
  }
  const description = row['description'];
  if (typeof description === 'string') {
    metadata = { ...metadata, description };
  }
  return metadata;
}

export function decodeDocument(
  row: Record<string, unknown>,
): GraphDocumentMetadata {
  const base = {
    documentId: readString(row, 'document_id'),
    properties: readJsonObject(row, 'properties'),
    metadata: readJsonObject(row, 'metadata'),
    ingestedAt: readString(row, 'ingested_at'),
    updatedAt: readString(row, 'updated_at'),
  } satisfies Omit<
    GraphDocumentMetadata,
    'title' | 'mimeType' | 'byteLength' | 'checksum'
  >;
  let document: GraphDocumentMetadata = base;
  const title = row['title'];
  if (typeof title === 'string') {
    document = { ...document, title };
  }
  const mimeType = row['mime_type'];
  if (typeof mimeType === 'string') {
    document = { ...document, mimeType };
  }
  const byteLength = row['byte_length'];
  if (typeof byteLength === 'number' || typeof byteLength === 'string') {
    const parsed = Number(byteLength);
    if (Number.isFinite(parsed)) {
      document = { ...document, byteLength: parsed };
    }
  }
  const checksum = row['checksum'];
  if (typeof checksum === 'string') {
    document = { ...document, checksum };
  }
  return document;
}

function readString(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  if (typeof value !== 'string') {
    throw new Error(`Expected string column "${key}".`);
  }
  return value;
}

function readNumber(row: Record<string, unknown>, key: string): number {
  const value = row[key];
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  throw new Error(`Expected finite number column "${key}".`);
}

function readBoolean(row: Record<string, unknown>, key: string): boolean {
  const value = row[key];
  if (value === true || value === 't' || value === 1) {
    return true;
  }
  if (value === false || value === 'f' || value === 0) {
    return false;
  }
  throw new Error(`Expected boolean column "${key}".`);
}

function readJsonObject(row: Record<string, unknown>, key: string): JsonObject {
  const value = decodeJson(row[key]);
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Expected JSON object column "${key}".`);
  }
  return value as JsonObject;
}

function readStringArray(row: Record<string, unknown>, key: string): string[] {
  const value = decodeJson(row[key]);
  if (
    !Array.isArray(value) ||
    !value.every((item): item is string => typeof item === 'string')
  ) {
    throw new Error(`Expected JSON string array column "${key}".`);
  }
  return value;
}

function readProvenance(
  row: Record<string, unknown>,
  key: string,
): readonly Provenance[] {
  const value = decodeJson(row[key]);
  if (!Array.isArray(value)) {
    throw new Error(`Expected JSON array column "${key}".`);
  }
  return value as unknown as readonly Provenance[];
}

function decodeJson(value: unknown): JsonValue {
  if (value === null || value === undefined) {
    throw new Error('Expected JSON value.');
  }
  if (typeof value === 'string') {
    return JSON.parse(value) as JsonValue;
  }
  return value as JsonValue;
}
