import type {
  GraphEdge,
  GraphNode,
  GraphSnapshot,
  JsonObject,
  JsonValue,
  Provenance,
} from '@knowledge-graph/graph-model';

import { GraphsonSerializationError } from './errors.js';
import { typed, wrapJsonValue } from './typed.js';
import type {
  Graphson1Edge,
  Graphson1Vertex,
  GraphsonDocument,
  GraphsonExportOptions,
  GraphsonVersion,
} from './types.js';

function vertexProperties(node: GraphNode): JsonObject {
  const properties: { [key: string]: JsonValue } = {
    displayLabel: node.label,
    aliases: [...node.aliases],
    weight: node.weight,
    properties: { ...node.properties },
    metadata: { ...node.metadata },
    provenance: node.provenance.map((item) => provenanceJson(item)),
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
  };
  if (node.content !== undefined) {
    properties.content = node.content;
  }
  return properties;
}

function provenanceJson(item: Provenance): JsonObject {
  const record: { [key: string]: JsonValue } = { origin: item.origin };
  if (item.provider !== undefined) {
    record.provider = item.provider;
  }
  if (item.method !== undefined) {
    record.method = item.method;
  }
  if (item.confidence !== undefined) {
    record.confidence = item.confidence;
  }
  if (item.documentId !== undefined) {
    record.documentId = item.documentId;
  }
  if (item.chunkId !== undefined) {
    record.chunkId = item.chunkId;
  }
  if (item.textRange !== undefined) {
    record.textRange = {
      start: item.textRange.start,
      end: item.textRange.end,
    };
  }
  return record;
}

function edgeProperties(edge: GraphEdge): JsonObject {
  return {
    weight: edge.weight,
    confidence: edge.confidence,
    directed: edge.directed,
    properties: { ...edge.properties },
    metadata: { ...edge.metadata },
    provenance: edge.provenance.map((item) => provenanceJson(item)),
    createdAt: edge.createdAt,
    updatedAt: edge.updatedAt,
  };
}

function labelsById(snapshot: GraphSnapshot): ReadonlyMap<string, string> {
  const labels = new Map<string, string>();
  for (const node of snapshot.nodes) {
    labels.set(node.id, node.type);
  }
  return labels;
}

function exportVertex1(node: GraphNode): Graphson1Vertex {
  return {
    id: node.id,
    label: node.type,
    properties: vertexProperties(node),
  };
}

function exportEdge1(
  edge: GraphEdge,
  labels: ReadonlyMap<string, string>,
): Graphson1Edge {
  return {
    id: edge.id,
    label: edge.type,
    outV: edge.source,
    inV: edge.target,
    outVLabel: labels.get(edge.source) ?? 'vertex',
    inVLabel: labels.get(edge.target) ?? 'vertex',
    properties: edgeProperties(edge),
  };
}

function vertexPropertyEntries(properties: JsonObject): unknown {
  const wrapped: { [key: string]: unknown } = {};
  let nextId = 1;
  for (const [key, value] of Object.entries(properties)) {
    wrapped[key] = [
      typed('g:VertexProperty', {
        id: typed('g:Int64', nextId),
        label: key,
        value: wrapJsonValue(value),
      }),
    ];
    nextId += 1;
  }
  return wrapped;
}

function edgePropertyEntries(properties: JsonObject): unknown {
  const wrapped: { [key: string]: unknown } = {};
  for (const [key, value] of Object.entries(properties)) {
    wrapped[key] = typed('g:Property', {
      key,
      value: wrapJsonValue(value),
    });
  }
  return wrapped;
}

function exportVertexTyped(node: GraphNode): unknown {
  return typed('g:Vertex', {
    id: node.id,
    label: node.type,
    properties: vertexPropertyEntries(vertexProperties(node)),
  });
}

function exportEdgeTyped(
  edge: GraphEdge,
  labels: ReadonlyMap<string, string>,
): unknown {
  return typed('g:Edge', {
    id: edge.id,
    label: edge.type,
    outV: edge.source,
    inV: edge.target,
    outVLabel: labels.get(edge.source) ?? 'vertex',
    inVLabel: labels.get(edge.target) ?? 'vertex',
    properties: edgePropertyEntries(edgeProperties(edge)),
  });
}

function exportForVersion(
  snapshot: GraphSnapshot,
  version: GraphsonVersion,
): Pick<GraphsonDocument, 'vertices' | 'edges'> {
  const labels = labelsById(snapshot);
  switch (version) {
    case '1.0':
      return {
        vertices: snapshot.nodes.map((node) => exportVertex1(node)),
        edges: snapshot.edges.map((edge) => exportEdge1(edge, labels)),
      };
    case '2.0':
    case '3.0':
      return {
        vertices: snapshot.nodes.map((node) => exportVertexTyped(node)),
        edges: snapshot.edges.map((edge) => exportEdgeTyped(edge, labels)),
      };
    default: {
      const _exhaustive: never = version;
      return _exhaustive;
    }
  }
}

export function exportGraphson(
  snapshot: GraphSnapshot,
  options: GraphsonExportOptions,
): GraphsonDocument {
  if (options.version === undefined) {
    throw new GraphsonSerializationError(
      'GraphSON export requires an explicit version (1.0, 2.0 or 3.0).',
    );
  }
  const body = exportForVersion(snapshot, options.version);
  return {
    version: options.version,
    metadata: snapshot.metadata,
    vertices: body.vertices,
    edges: body.edges,
    communities: [...snapshot.communities],
  };
}
