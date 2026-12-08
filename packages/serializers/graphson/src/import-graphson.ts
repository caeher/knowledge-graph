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
} from '@caeher/knowledge-graph-graph-model';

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

/** Otras bases usan ids numéricos. */
function asId(value: unknown, field: string): string {
  return typeof value === 'number' ? String(value) : asString(value, field);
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

function hasValue(item: unknown): item is { readonly value: unknown } {
  return (
    item !== null &&
    typeof item === 'object' &&
    !Array.isArray(item) &&
    'value' in item
  );
}

/** Cada clave lleva una lista de propiedades; varias forman un multivalor. */
function vertexProperties(value: unknown): JsonObject {
  return Object.fromEntries(
    Object.entries(asRecord(value ?? {})).map(([key, nested]) => {
      const list = Array.isArray(nested) ? nested : [nested];
      if (list.length === 0 || !list.every(hasValue)) {
        return [key, asJsonValue(nested)];
      }
      const values = list.map((item) => asJsonValue(item.value));
      return [key, values.length === 1 ? values[0]! : values];
    }),
  );
}

function edgeProperties(value: unknown, version: GraphsonVersion): JsonObject {
  return Object.fromEntries(
    Object.entries(asRecord(value ?? {})).map(([key, nested]) => [
      key,
      asJsonValue(
        version !== '1.0' && hasValue(nested) ? nested.value : nested,
      ),
    ]),
  );
}

const NODE_FIELDS = [
  'displayLabel',
  'aliases',
  'content',
  'weight',
  'properties',
  'metadata',
  'provenance',
  'createdAt',
  'updatedAt',
];
const EDGE_FIELDS = [
  'directed',
  'weight',
  'confidence',
  'properties',
  'metadata',
  'provenance',
  'createdAt',
  'updatedAt',
];

/** Las propiedades de otros grafos se conservan junto a las propias. */
function ownProperties(
  values: JsonObject,
  known: readonly string[],
): JsonObject {
  return {
    ...Object.fromEntries(
      Object.entries(values).filter(([key]) => !known.includes(key)),
    ),
    ...asJsonObject(values.properties),
  };
}

function nodeFromProperties(
  id: string,
  type: string,
  values: JsonObject,
): NodeInput {
  const { aliases, content, weight, createdAt, updatedAt } = values;
  const label = values.displayLabel ?? values.name;
  return {
    id,
    type,
    label: typeof label === 'string' ? label : id,
    aliases: Array.isArray(aliases)
      ? aliases.filter((item): item is string => typeof item === 'string')
      : [],
    properties: ownProperties(values, NODE_FIELDS),
    metadata: asJsonObject(values.metadata),
    provenance: parseProvenance(values.provenance),
    ...(typeof content === 'string' ? { content } : {}),
    ...(typeof weight === 'number' ? { weight } : {}),
    ...(typeof createdAt === 'string' ? { createdAt } : {}),
    ...(typeof updatedAt === 'string' ? { updatedAt } : {}),
  };
}

function importVertex(value: unknown): NodeInput {
  const record = asRecord(unwrapTyped(value));
  return nodeFromProperties(
    asId(record.id, 'vertex.id'),
    asString(record.label, 'vertex.label'),
    vertexProperties(record.properties),
  );
}

function importEdge(value: unknown, version: GraphsonVersion): EdgeInput {
  const record = asRecord(unwrapTyped(value));
  const values = edgeProperties(record.properties, version);
  const { directed, weight, confidence, createdAt, updatedAt } = values;
  return {
    id: asId(record.id, 'edge.id'),
    type: asString(record.label, 'edge.label'),
    source: asId(record.outV, 'edge.outV'),
    target: asId(record.inV, 'edge.inV'),
    // En TinkerPop toda relación tiene dirección.
    directed: typeof directed === 'boolean' ? directed : true,
    properties: ownProperties(values, EDGE_FIELDS),
    metadata: asJsonObject(values.metadata),
    provenance: parseProvenance(values.provenance),
    ...(typeof weight === 'number' ? { weight } : {}),
    ...(typeof confidence === 'number' ? { confidence } : {}),
    ...(typeof createdAt === 'string' ? { createdAt } : {}),
    ...(typeof updatedAt === 'string' ? { updatedAt } : {}),
  };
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
    metadata: metadataInput(document.metadata ?? {}),
    nodes: vertices.map((vertex) => importVertex(vertex)),
    edges: edges.map((edge) => importEdge(edge, document.version)),
    communities: communities.map((community) => communityInput(community)),
  });
}
