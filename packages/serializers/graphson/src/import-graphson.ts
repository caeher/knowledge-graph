import {
  normalizeGraphSnapshotInput,
  type CommunityInput,
  type EdgeInput,
  type GraphMetadataInput,
  type GraphSnapshot,
  type JsonObject,
  type JsonValue,
  type NodeInput,
  type ProvenanceInput,
  type ProvenanceOrigin,
} from '@knowledge-graph/graph-model';

import { GraphsonSerializationError } from './errors.js';
import { unwrapTyped } from './typed.js';
import {
  GRAPHSON_VERSIONS,
  type GraphsonDocument,
  type GraphsonVersion,
} from './types.js';

const PROVENANCE_ORIGINS: readonly ProvenanceOrigin[] = [
  'explicit',
  'extracted',
  'structural',
  'inferred',
  'semantic',
  'manual',
];

function isGraphsonVersion(value: unknown): value is GraphsonVersion {
  return (
    typeof value === 'string' &&
    (GRAPHSON_VERSIONS as readonly string[]).includes(value)
  );
}

function asRecord(value: unknown): { readonly [key: string]: unknown } {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new GraphsonSerializationError('Expected a GraphSON object.');
  }
  return value as { readonly [key: string]: unknown };
}

function asString(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new GraphsonSerializationError(`Expected string ${field}.`);
  }
  return value;
}

function asJsonObject(value: unknown): JsonObject {
  if (value === undefined) {
    return {};
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new GraphsonSerializationError('Expected a JSON object.');
  }
  return value as JsonObject;
}

function asJsonValue(value: unknown): JsonValue {
  return value as JsonValue;
}

function isProvenanceOrigin(value: string): value is ProvenanceOrigin {
  return (PROVENANCE_ORIGINS as readonly string[]).includes(value);
}

function parseProvenance(value: unknown): ProvenanceInput[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((item) => {
    const record = asRecord(item);
    const origin = asString(record.origin, 'provenance.origin');
    if (!isProvenanceOrigin(origin)) {
      throw new GraphsonSerializationError(
        `Invalid provenance origin "${origin}".`,
      );
    }
    const provider = record.provider;
    const method = record.method;
    const confidence = record.confidence;
    const documentId = record.documentId;
    const chunkId = record.chunkId;
    const textRange = record.textRange;
    const rangeRecord =
      textRange === undefined ? undefined : asRecord(textRange);
    return {
      origin,
      ...(typeof provider === 'string' ? { provider } : {}),
      ...(typeof method === 'string' ? { method } : {}),
      ...(typeof confidence === 'number' ? { confidence } : {}),
      ...(typeof documentId === 'string' ? { documentId } : {}),
      ...(typeof chunkId === 'string' ? { chunkId } : {}),
      ...(rangeRecord === undefined
        ? {}
        : {
            textRange: {
              start: Number(rangeRecord.start),
              end: Number(rangeRecord.end),
            },
          }),
    };
  });
}

function flattenVertexProperties(value: unknown): JsonObject {
  const record = asRecord(value);
  const properties: { [key: string]: JsonValue } = {};
  for (const [key, nested] of Object.entries(record)) {
    if (Array.isArray(nested)) {
      const first = nested[0];
      const unwrapped = asRecord(unwrapTyped(first));
      properties[key] = asJsonValue(
        unwrapped.value === undefined ? unwrapped : unwrapped.value,
      );
      continue;
    }
    const unwrapped = unwrapTyped(nested);
    if (
      unwrapped !== null &&
      typeof unwrapped === 'object' &&
      !Array.isArray(unwrapped) &&
      'value' in unwrapped
    ) {
      properties[key] = asJsonValue(
        (unwrapped as { readonly value: unknown }).value,
      );
      continue;
    }
    properties[key] = asJsonValue(unwrapped);
  }
  return properties;
}

function flattenEdgeProperties(value: unknown): JsonObject {
  const record = asRecord(value);
  const properties: { [key: string]: JsonValue } = {};
  for (const [key, nested] of Object.entries(record)) {
    const unwrapped = unwrapTyped(nested);
    if (
      unwrapped !== null &&
      typeof unwrapped === 'object' &&
      !Array.isArray(unwrapped) &&
      'value' in unwrapped
    ) {
      properties[key] = asJsonValue(
        (unwrapped as { readonly value: unknown }).value,
      );
      continue;
    }
    properties[key] = asJsonValue(unwrapped);
  }
  return properties;
}

function nodeFromProperties(
  id: string,
  type: string,
  properties: JsonObject,
): NodeInput {
  const aliasesValue = properties.aliases;
  const aliases = Array.isArray(aliasesValue)
    ? aliasesValue.filter((item): item is string => typeof item === 'string')
    : [];
  const content = properties.content;
  const weight = properties.weight;
  const createdAt = properties.createdAt;
  const updatedAt = properties.updatedAt;
  const displayLabel = properties.displayLabel;
  return {
    id,
    type,
    label: typeof displayLabel === 'string' ? displayLabel : id,
    aliases,
    properties: asJsonObject(properties.properties),
    metadata: asJsonObject(properties.metadata),
    provenance: parseProvenance(properties.provenance),
    ...(typeof content === 'string' ? { content } : {}),
    ...(typeof weight === 'number' ? { weight } : {}),
    ...(typeof createdAt === 'string' ? { createdAt } : {}),
    ...(typeof updatedAt === 'string' ? { updatedAt } : {}),
  };
}

function edgeFromProperties(
  id: string,
  type: string,
  source: string,
  target: string,
  properties: JsonObject,
): EdgeInput {
  const directed = properties.directed;
  const weight = properties.weight;
  const confidence = properties.confidence;
  const createdAt = properties.createdAt;
  const updatedAt = properties.updatedAt;
  return {
    id,
    type,
    source,
    target,
    properties: asJsonObject(properties.properties),
    metadata: asJsonObject(properties.metadata),
    provenance: parseProvenance(properties.provenance),
    ...(typeof directed === 'boolean' ? { directed } : {}),
    ...(typeof weight === 'number' ? { weight } : {}),
    ...(typeof confidence === 'number' ? { confidence } : {}),
    ...(typeof createdAt === 'string' ? { createdAt } : {}),
    ...(typeof updatedAt === 'string' ? { updatedAt } : {}),
  };
}

function importVertex(value: unknown, version: GraphsonVersion): NodeInput {
  switch (version) {
    case '1.0': {
      const record = asRecord(value);
      return nodeFromProperties(
        asString(record.id, 'vertex.id'),
        asString(record.label, 'vertex.label'),
        asJsonObject(record.properties),
      );
    }
    case '2.0':
    case '3.0': {
      const record = asRecord(unwrapTyped(value));
      return nodeFromProperties(
        asString(record.id, 'vertex.id'),
        asString(record.label, 'vertex.label'),
        flattenVertexProperties(record.properties),
      );
    }
    default: {
      const _exhaustive: never = version;
      return _exhaustive;
    }
  }
}

function importEdge(value: unknown, version: GraphsonVersion): EdgeInput {
  switch (version) {
    case '1.0': {
      const record = asRecord(value);
      return edgeFromProperties(
        asString(record.id, 'edge.id'),
        asString(record.label, 'edge.label'),
        asString(record.outV, 'edge.outV'),
        asString(record.inV, 'edge.inV'),
        asJsonObject(record.properties),
      );
    }
    case '2.0':
    case '3.0': {
      const record = asRecord(unwrapTyped(value));
      return edgeFromProperties(
        asString(record.id, 'edge.id'),
        asString(record.label, 'edge.label'),
        asString(record.outV, 'edge.outV'),
        asString(record.inV, 'edge.inV'),
        flattenEdgeProperties(record.properties),
      );
    }
    default: {
      const _exhaustive: never = version;
      return _exhaustive;
    }
  }
}

function metadataInput(value: unknown): GraphMetadataInput {
  const record = asRecord(value);
  const title = record.title;
  const description = record.description;
  const schemaVersion = record.schemaVersion;
  const createdAt = record.createdAt;
  const updatedAt = record.updatedAt;
  return {
    properties: asJsonObject(record.properties),
    ...(typeof schemaVersion === 'string' ? { schemaVersion } : {}),
    ...(typeof createdAt === 'string' ? { createdAt } : {}),
    ...(typeof updatedAt === 'string' ? { updatedAt } : {}),
    ...(typeof title === 'string' ? { title } : {}),
    ...(typeof description === 'string' ? { description } : {}),
  };
}

function communityInput(value: unknown): CommunityInput {
  const record = asRecord(value);
  const id = asString(record.id, 'community.id');
  const label = record.label;
  const memberNodeIds = Array.isArray(record.memberNodeIds)
    ? record.memberNodeIds.filter(
        (item): item is string => typeof item === 'string',
      )
    : [];
  return {
    id,
    memberNodeIds,
    properties: asJsonObject(record.properties),
    metadata: asJsonObject(record.metadata),
    ...(typeof label === 'string' ? { label } : {}),
  };
}

function parseDocument(source: GraphsonDocument | string): GraphsonDocument {
  if (typeof source !== 'string') {
    return source;
  }
  return asRecord(JSON.parse(source)) as unknown as GraphsonDocument;
}

export function importGraphson(
  source: GraphsonDocument | string,
): GraphSnapshot {
  const document = parseDocument(source);
  if (!isGraphsonVersion(document.version)) {
    throw new GraphsonSerializationError(
      'GraphSON document must declare an explicit version of 1.0, 2.0 or 3.0.',
    );
  }
  const vertices = Array.isArray(document.vertices) ? document.vertices : [];
  const edges = Array.isArray(document.edges) ? document.edges : [];
  const communities = Array.isArray(document.communities)
    ? document.communities
    : [];
  return normalizeGraphSnapshotInput({
    metadata: metadataInput(document.metadata),
    nodes: vertices.map((vertex) => importVertex(vertex, document.version)),
    edges: edges.map((edge) => importEdge(edge, document.version)),
    communities: communities.map((community) => communityInput(community)),
  });
}
