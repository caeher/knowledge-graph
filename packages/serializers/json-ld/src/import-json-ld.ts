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

import {
  expandJsonLdNode,
  processContext,
  type ProcessedContext,
} from './context.js';
import { DEFAULT_JSON_LD_CONTEXT } from './default-context.js';
import { JsonLdSerializationError } from './errors.js';
import {
  idFromResourceIri,
  KG_ALIASES,
  KG_BASE,
  KG_CHUNK_ID,
  KG_COMMUNITY_CLASS,
  KG_CONFIDENCE,
  KG_CONTENT,
  KG_CREATED_AT,
  KG_DIRECTED,
  KG_DOCUMENT_ID,
  KG_GRAPH_TYPE,
  KG_HAS_PROVENANCE,
  KG_KIND,
  KG_LABEL,
  KG_MEMBER,
  KG_METADATA,
  KG_METHOD,
  KG_NODE_CLASS,
  KG_NODE_TYPE,
  KG_ORIGIN,
  KG_PROPERTIES,
  KG_PROVENANCE_CLASS,
  KG_PROVIDER,
  KG_RELATIONSHIP_CLASS,
  KG_RELATIONSHIP_TYPE,
  KG_SCHEMA_VERSION,
  KG_SOURCE,
  KG_TARGET,
  KG_TEXT_RANGE_END,
  KG_TEXT_RANGE_START,
  KG_UPDATED_AT,
  KG_WEIGHT,
  type ResourceKind,
} from './iri.js';
import type {
  JsonLdDocument,
  JsonLdImportOptions,
  JsonLdNode,
} from './types.js';

const PROVENANCE_ORIGINS: readonly ProvenanceOrigin[] = [
  'explicit',
  'extracted',
  'structural',
  'inferred',
  'semantic',
  'manual',
];

const MODEL_CLASSES: ReadonlySet<string> = new Set([
  KG_GRAPH_TYPE,
  KG_NODE_CLASS,
  KG_RELATIONSHIP_CLASS,
  KG_COMMUNITY_CLASS,
  KG_PROVENANCE_CLASS,
]);

function isProvenanceOrigin(value: string): value is ProvenanceOrigin {
  return (PROVENANCE_ORIGINS as readonly string[]).includes(value);
}

function asObject(value: JsonValue | undefined): JsonObject | undefined {
  if (
    value === undefined ||
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    return undefined;
  }
  return value;
}

/** En la forma expandida hasta los valores únicos vienen en una lista. */
function single(value: JsonValue | undefined): JsonValue | undefined {
  return Array.isArray(value) && value.length === 1 ? value[0] : value;
}

function asString(value: JsonValue | undefined): string | undefined {
  const item = single(value);
  return typeof item === 'string' ? item : undefined;
}

/** Al pasar por RDF, números y booleanos pueden volver como texto. */
function asNumber(value: JsonValue | undefined): number | undefined {
  const item = single(value);
  const number =
    typeof item === 'string' && item.trim() !== '' ? Number(item) : item;
  return typeof number === 'number' && Number.isFinite(number)
    ? number
    : undefined;
}

function asBoolean(value: JsonValue | undefined): boolean | undefined {
  const item = single(value);
  if (item === 'true' || item === 'false') {
    return item === 'true';
  }
  return typeof item === 'boolean' ? item : undefined;
}

function asStringArray(value: JsonValue | undefined): string[] {
  if (typeof value === 'string') {
    return [value];
  }
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string');
}

function referenceIris(value: JsonValue | undefined): string[] {
  if (value === undefined) {
    return [];
  }
  const items = Array.isArray(value) ? value : [value];
  const iris: string[] = [];
  for (const item of items) {
    if (typeof item === 'string') {
      iris.push(item);
      continue;
    }
    const object = asObject(item);
    const id = asString(object?.['@id']);
    if (id !== undefined) {
      iris.push(id);
    }
  }
  return iris;
}

function parseJsonObject(value: JsonValue | undefined): JsonObject {
  const text = asString(value);
  if (text === undefined) {
    return {};
  }
  const parsed: unknown = JSON.parse(text);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new JsonLdSerializationError('Expected a JSON object payload.');
  }
  return parsed as JsonObject;
}

function typeList(node: JsonObject): string[] {
  const value = node['@type'];
  if (typeof value === 'string') {
    return [value];
  }
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string');
  }
  return [];
}

function kindOf(node: JsonObject): ResourceKind | undefined {
  const kind = asString(node[KG_KIND]);
  switch (kind) {
    case 'graph':
    case 'node':
    case 'relationship':
    case 'community':
    case 'provenance':
      return kind;
    case undefined:
      break;
    default:
      break;
  }
  const types = typeList(node);
  if (types.includes(KG_GRAPH_TYPE)) {
    return 'graph';
  }
  if (types.includes(KG_RELATIONSHIP_CLASS)) {
    return 'relationship';
  }
  if (types.includes(KG_COMMUNITY_CLASS)) {
    return 'community';
  }
  if (types.includes(KG_PROVENANCE_CLASS)) {
    return 'provenance';
  }
  if (types.includes(KG_NODE_CLASS)) {
    return 'node';
  }
  return undefined;
}

function parseDocument(
  source: JsonLdDocument | readonly JsonLdNode[] | string,
): JsonLdDocument {
  const parsed: unknown =
    typeof source === 'string' ? JSON.parse(source) : source;
  // La forma expandida es una lista de nodos sin contexto.
  if (Array.isArray(parsed)) {
    return { '@context': {}, '@graph': parsed as JsonLdNode[] };
  }
  if (parsed === null || typeof parsed !== 'object') {
    throw new JsonLdSerializationError(
      'JSON-LD document must be an object or an array of nodes.',
    );
  }
  const record = parsed as { [key: string]: unknown };
  const graph = record['@graph'];
  if (!Array.isArray(graph)) {
    throw new JsonLdSerializationError('JSON-LD document must include @graph.');
  }
  return {
    '@context': (record['@context'] ?? {}) as JsonLdDocument['@context'],
    '@graph': graph as JsonLdNode[],
  };
}

/**
 * Un contexto propio puede llevar `label` a otro vocabulario. En los nodos de
 * este modelo los términos conservan su significado, sea cual sea su IRI.
 */
function expandNode(
  node: JsonLdNode,
  context: ProcessedContext,
  canonical: ProcessedContext,
): JsonObject {
  const expanded = expandJsonLdNode(node, context);
  return typeList(expanded).some((type) => MODEL_CLASSES.has(type))
    ? expandJsonLdNode(node, canonical)
    : expanded;
}

function provenanceFromNode(node: JsonObject): ProvenanceInput {
  const origin = asString(node[KG_ORIGIN]);
  if (origin === undefined || !isProvenanceOrigin(origin)) {
    throw new JsonLdSerializationError(
      'Provenance node is missing a valid origin.',
    );
  }
  const start = asNumber(node[KG_TEXT_RANGE_START]);
  const end = asNumber(node[KG_TEXT_RANGE_END]);
  const provider = asString(node[KG_PROVIDER]);
  const method = asString(node[KG_METHOD]);
  const confidence = asNumber(node[KG_CONFIDENCE]);
  const documentId = asString(node[KG_DOCUMENT_ID]);
  const chunkId = asString(node[KG_CHUNK_ID]);
  return {
    origin,
    ...(provider === undefined ? {} : { provider }),
    ...(method === undefined ? {} : { method }),
    ...(confidence === undefined ? {} : { confidence }),
    ...(documentId === undefined ? {} : { documentId }),
    ...(chunkId === undefined ? {} : { chunkId }),
    ...(start === undefined || end === undefined
      ? {}
      : { textRange: { start, end } }),
  };
}

function metadataFromNode(node: JsonObject | undefined): GraphMetadataInput {
  if (node === undefined) {
    return {};
  }
  const title =
    asString(node['https://schema.org/name']) ?? asString(node[KG_LABEL]);
  const description = asString(node['https://schema.org/description']);
  const schemaVersion = asString(node[KG_SCHEMA_VERSION]);
  const createdAt = asString(node[KG_CREATED_AT]);
  const updatedAt = asString(node[KG_UPDATED_AT]);
  return {
    properties: parseJsonObject(node[KG_METADATA]),
    ...(schemaVersion === undefined ? {} : { schemaVersion }),
    ...(createdAt === undefined ? {} : { createdAt }),
    ...(updatedAt === undefined ? {} : { updatedAt }),
    ...(title === undefined ? {} : { title }),
    ...(description === undefined ? {} : { description }),
  };
}

function nodeFromJson(
  node: JsonObject,
  provenanceByIri: ReadonlyMap<string, ProvenanceInput>,
  baseIri: string,
): NodeInput {
  const id = asString(node['@id']);
  if (id === undefined) {
    throw new JsonLdSerializationError('JSON-LD node is missing @id.');
  }
  const type = asString(node[KG_NODE_TYPE]);
  const label = asString(node[KG_LABEL]);
  if (type === undefined || label === undefined) {
    throw new JsonLdSerializationError(
      `JSON-LD node ${id} is missing nodeType or label.`,
    );
  }
  const content = asString(node[KG_CONTENT]);
  const weight = asNumber(node[KG_WEIGHT]);
  const createdAt = asString(node[KG_CREATED_AT]);
  const updatedAt = asString(node[KG_UPDATED_AT]);
  const provenance = referenceIris(node[KG_HAS_PROVENANCE])
    .map((iri) => provenanceByIri.get(iri))
    .filter((item): item is ProvenanceInput => item !== undefined);
  return {
    id: idFromResourceIri(id, 'node', baseIri),
    type,
    label,
    aliases: asStringArray(node[KG_ALIASES]),
    properties: parseJsonObject(node[KG_PROPERTIES]),
    metadata: parseJsonObject(node[KG_METADATA]),
    provenance,
    ...(content === undefined ? {} : { content }),
    ...(weight === undefined ? {} : { weight }),
    ...(createdAt === undefined ? {} : { createdAt }),
    ...(updatedAt === undefined ? {} : { updatedAt }),
  };
}

function edgeFromJson(
  node: JsonObject,
  provenanceByIri: ReadonlyMap<string, ProvenanceInput>,
  baseIri: string,
): EdgeInput {
  const id = asString(node['@id']);
  const type = asString(node[KG_RELATIONSHIP_TYPE]);
  const sources = referenceIris(node[KG_SOURCE]);
  const targets = referenceIris(node[KG_TARGET]);
  if (
    id === undefined ||
    type === undefined ||
    sources[0] === undefined ||
    targets[0] === undefined
  ) {
    throw new JsonLdSerializationError(
      'JSON-LD relationship is missing id, type, source or target.',
    );
  }
  const directed = asBoolean(node[KG_DIRECTED]);
  const weight = asNumber(node[KG_WEIGHT]);
  const confidence = asNumber(node[KG_CONFIDENCE]);
  const createdAt = asString(node[KG_CREATED_AT]);
  const updatedAt = asString(node[KG_UPDATED_AT]);
  const provenance = referenceIris(node[KG_HAS_PROVENANCE])
    .map((iri) => provenanceByIri.get(iri))
    .filter((item): item is ProvenanceInput => item !== undefined);
  return {
    id: idFromResourceIri(id, 'relationship', baseIri),
    source: idFromResourceIri(sources[0], 'node', baseIri),
    target: idFromResourceIri(targets[0], 'node', baseIri),
    type,
    properties: parseJsonObject(node[KG_PROPERTIES]),
    metadata: parseJsonObject(node[KG_METADATA]),
    provenance,
    ...(directed === undefined ? {} : { directed }),
    ...(weight === undefined ? {} : { weight }),
    ...(confidence === undefined ? {} : { confidence }),
    ...(createdAt === undefined ? {} : { createdAt }),
    ...(updatedAt === undefined ? {} : { updatedAt }),
  };
}

function communityFromJson(node: JsonObject, baseIri: string): CommunityInput {
  const id = asString(node['@id']);
  if (id === undefined) {
    throw new JsonLdSerializationError('JSON-LD community is missing @id.');
  }
  const label = asString(node[KG_LABEL]);
  return {
    id: idFromResourceIri(id, 'community', baseIri),
    memberNodeIds: referenceIris(node[KG_MEMBER]).map((iri) =>
      idFromResourceIri(iri, 'node', baseIri),
    ),
    properties: parseJsonObject(node[KG_PROPERTIES]),
    metadata: parseJsonObject(node[KG_METADATA]),
    ...(label === undefined ? {} : { label }),
  };
}

export function importJsonLd(
  source: JsonLdDocument | readonly JsonLdNode[] | string,
  options: JsonLdImportOptions = {},
): GraphSnapshot {
  const document = parseDocument(source);
  const context = processContext(document['@context'], options);
  const defaults = processContext(DEFAULT_JSON_LD_CONTEXT);
  const canonical: ProcessedContext = {
    ...context,
    terms: { ...context.terms, ...defaults.terms },
  };
  const expanded = document['@graph'].map((node) =>
    expandNode(node, context, canonical),
  );
  const provenanceByIri = new Map<string, ProvenanceInput>();
  const nodes: NodeInput[] = [];
  const edges: EdgeInput[] = [];
  const communities: CommunityInput[] = [];
  let metadataNode: JsonObject | undefined;
  const baseIri = context.base ?? KG_BASE;

  for (const node of expanded) {
    if (kindOf(node) === 'provenance') {
      const iri = asString(node['@id']);
      if (iri !== undefined) {
        provenanceByIri.set(iri, provenanceFromNode(node));
      }
    }
  }

  for (const node of expanded) {
    const kind = kindOf(node);
    switch (kind) {
      case 'graph':
        metadataNode = node;
        break;
      case 'node':
        nodes.push(nodeFromJson(node, provenanceByIri, baseIri));
        break;
      case 'relationship':
        edges.push(edgeFromJson(node, provenanceByIri, baseIri));
        break;
      case 'community':
        communities.push(communityFromJson(node, baseIri));
        break;
      case 'provenance':
      case undefined:
        break;
      default: {
        const _exhaustive: never = kind;
        return _exhaustive;
      }
    }
  }

  return normalizeGraphSnapshotInput({
    metadata: metadataFromNode(metadataNode),
    nodes,
    edges,
    communities,
  });
}
