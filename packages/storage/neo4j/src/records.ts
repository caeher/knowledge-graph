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
import { isInt } from 'neo4j-driver';

import {
  METADATA_JSON_KEY,
  PROPERTIES_JSON_KEY,
  PROVENANCE_JSON_KEY,
} from './labels.js';

export function toPlain(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (isInt(value)) {
    return value.toNumber();
  }
  if (Array.isArray(value)) {
    return value.map(toPlain);
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    const out: Record<string, unknown> = {};
    for (const [key, nested] of entries) {
      out[key] = toPlain(nested);
    }
    return out;
  }
  return value;
}

export function recordToPlain(record: {
  readonly keys: readonly PropertyKey[];
  get(key: PropertyKey): unknown;
}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of record.keys) {
    out[String(key)] = toPlain(record.get(key));
  }
  return out;
}

export function decodeNode(row: Record<string, unknown>): GraphNode {
  const base = {
    id: readString(row, 'id'),
    type: readString(row, 'type'),
    label: readString(row, 'label'),
    aliases: readStringArray(row, 'aliases'),
    weight: readNumber(row, 'weight'),
    properties: readJsonObject(row, PROPERTIES_JSON_KEY),
    metadata: readJsonObject(row, METADATA_JSON_KEY),
    provenance: readProvenance(row, PROVENANCE_JSON_KEY),
    createdAt: readString(row, 'createdAt'),
    updatedAt: readString(row, 'updatedAt'),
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
    properties: readJsonObject(row, PROPERTIES_JSON_KEY),
    metadata: readJsonObject(row, METADATA_JSON_KEY),
    provenance: readProvenance(row, PROVENANCE_JSON_KEY),
    createdAt: readString(row, 'createdAt'),
    updatedAt: readString(row, 'updatedAt'),
  };
}

export function decodeCommunity(
  row: Record<string, unknown>,
): GraphStorageCommunityRecord {
  const base = {
    id: readString(row, 'id'),
    memberNodeIds: readStringArray(row, 'memberNodeIds'),
    properties: readJsonObject(row, PROPERTIES_JSON_KEY),
    metadata: readJsonObject(row, METADATA_JSON_KEY),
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
    schemaVersion: readString(row, 'schemaVersion'),
    createdAt: readString(row, 'createdAt'),
    updatedAt: readString(row, 'updatedAt'),
    properties: readJsonObject(row, PROPERTIES_JSON_KEY),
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
    documentId: readString(row, 'documentId'),
    properties: readJsonObject(row, PROPERTIES_JSON_KEY),
    metadata: readJsonObject(row, METADATA_JSON_KEY),
    ingestedAt: readString(row, 'ingestedAt'),
    updatedAt: readString(row, 'updatedAt'),
  } satisfies Omit<
    GraphDocumentMetadata,
    'title' | 'mimeType' | 'byteLength' | 'checksum'
  >;
  let document: GraphDocumentMetadata = base;
  const title = row['title'];
  if (typeof title === 'string') {
    document = { ...document, title };
  }
  const mimeType = row['mimeType'];
  if (typeof mimeType === 'string') {
    document = { ...document, mimeType };
  }
  const byteLength = row['byteLength'];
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
    throw new Error(`Expected string property "${key}".`);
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
  throw new Error(`Expected finite number property "${key}".`);
}

function readBoolean(row: Record<string, unknown>, key: string): boolean {
  const value = row[key];
  if (value === true || value === 1) {
    return true;
  }
  if (value === false || value === 0) {
    return false;
  }
  throw new Error(`Expected boolean property "${key}".`);
}

function readJsonObject(row: Record<string, unknown>, key: string): JsonObject {
  const value = decodeJson(row[key]);
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Expected JSON object property "${key}".`);
  }
  return value as JsonObject;
}

function readStringArray(row: Record<string, unknown>, key: string): string[] {
  const value = row[key];
  if (typeof value === 'string') {
    const parsed = decodeJson(value);
    if (
      Array.isArray(parsed) &&
      parsed.every((item): item is string => typeof item === 'string')
    ) {
      return parsed;
    }
  }
  if (
    Array.isArray(value) &&
    value.every((item): item is string => typeof item === 'string')
  ) {
    return value;
  }
  throw new Error(`Expected string array property "${key}".`);
}

function readProvenance(
  row: Record<string, unknown>,
  key: string,
): readonly Provenance[] {
  const value = decodeJson(row[key]);
  if (!Array.isArray(value)) {
    throw new Error(`Expected JSON array property "${key}".`);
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
