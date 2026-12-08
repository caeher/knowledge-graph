import type {
  Community,
  GraphEdge,
  GraphMetadata,
  GraphNode,
  GraphSnapshot,
  JsonObject,
  JsonValue,
  Provenance,
} from '@caeher/knowledge-graph-graph-model';

import { DEFAULT_JSON_LD_CONTEXT } from './default-context.js';
import { JsonLdSerializationError } from './errors.js';
import {
  graphIri,
  KG_BASE,
  KG_COMMUNITY_CLASS,
  KG_GRAPH_TYPE,
  KG_NODE_CLASS,
  KG_PROVENANCE_CLASS,
  KG_RELATIONSHIP_CLASS,
  resourceIri,
} from './iri.js';
import { resolveEdgeTypeIri, resolveNodeTypeIri } from './type-vocabulary.js';
import type {
  JsonLdDocument,
  JsonLdExportOptions,
  JsonLdNode,
} from './types.js';

function mergeContext(
  override: JsonLdExportOptions['context'],
): JsonLdDocument['@context'] {
  if (override === undefined) {
    return DEFAULT_JSON_LD_CONTEXT;
  }
  if (typeof override === 'string') {
    return [DEFAULT_JSON_LD_CONTEXT, override];
  }
  if (Array.isArray(override)) {
    return [DEFAULT_JSON_LD_CONTEXT, ...override];
  }
  return { ...DEFAULT_JSON_LD_CONTEXT, ...override };
}

function jsonObjectOrEmpty(value: JsonObject): string | undefined {
  if (Object.keys(value).length === 0) {
    return undefined;
  }
  return JSON.stringify(value);
}

function provenanceNodes(
  ownerKind: 'node' | 'relationship',
  ownerId: string,
  provenance: readonly Provenance[],
  baseIri: string,
): { nodes: JsonLdNode[]; iris: string[] } {
  const nodes: JsonLdNode[] = [];
  const iris: string[] = [];
  provenance.forEach((item, index) => {
    const iri = resourceIri(
      'provenance',
      `${ownerKind}/${ownerId}/${String(index)}`,
      baseIri,
    );
    iris.push(iri);
    const node: { [key: string]: JsonValue } = {
      '@id': iri,
      '@type': KG_PROVENANCE_CLASS,
      kind: 'provenance',
      origin: item.origin,
    };
    if (item.provider !== undefined) {
      node.provider = item.provider;
    }
    if (item.method !== undefined) {
      node.method = item.method;
    }
    if (item.confidence !== undefined) {
      node.confidence = item.confidence;
    }
    if (item.documentId !== undefined) {
      node.documentId = item.documentId;
    }
    if (item.chunkId !== undefined) {
      node.chunkId = item.chunkId;
    }
    if (item.textRange !== undefined) {
      node.textRangeStart = item.textRange.start;
      node.textRangeEnd = item.textRange.end;
    }
    nodes.push(node);
  });
  return { nodes, iris };
}

function exportMetadata(metadata: GraphMetadata, baseIri: string): JsonLdNode {
  const node: { [key: string]: JsonValue } = {
    '@id': graphIri(baseIri),
    '@type': KG_GRAPH_TYPE,
    kind: 'graph',
    schemaVersion: metadata.schemaVersion,
    createdAt: metadata.createdAt,
    updatedAt: metadata.updatedAt,
  };
  if (metadata.title !== undefined) {
    node.title = metadata.title;
  }
  if (metadata.description !== undefined) {
    node.description = metadata.description;
  }
  const metadataJson = jsonObjectOrEmpty(metadata.properties);
  if (metadataJson !== undefined) {
    node.metadataJson = metadataJson;
  }
  return node;
}

function exportNode(
  node: GraphNode,
  options: JsonLdExportOptions,
  baseIri: string,
): { node: JsonLdNode; provenance: JsonLdNode[] } {
  const iri = resourceIri('node', node.id, baseIri);
  const vocabularyType = resolveNodeTypeIri(node.type, options.typeVocabulary);
  const provenance = provenanceNodes('node', node.id, node.provenance, baseIri);
  const record: { [key: string]: JsonValue } = {
    '@id': iri,
    '@type': [KG_NODE_CLASS, vocabularyType],
    kind: 'node',
    nodeType: node.type,
    label: node.label,
    weight: node.weight,
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
  };
  if (node.aliases.length > 0) {
    record.aliases = [...node.aliases];
  }
  if (node.content !== undefined) {
    record.content = node.content;
  }
  const propertiesJson = jsonObjectOrEmpty(node.properties);
  if (propertiesJson !== undefined) {
    record.propertiesJson = propertiesJson;
  }
  const metadataJson = jsonObjectOrEmpty(node.metadata);
  if (metadataJson !== undefined) {
    record.metadataJson = metadataJson;
  }
  if (provenance.iris.length === 1) {
    record.hasProvenance = { '@id': provenance.iris[0] ?? iri };
  } else if (provenance.iris.length > 1) {
    record.hasProvenance = provenance.iris.map((value) => ({ '@id': value }));
  }
  return { node: record, provenance: provenance.nodes };
}

function exportEdge(
  edge: GraphEdge,
  options: JsonLdExportOptions,
  baseIri: string,
): { node: JsonLdNode; provenance: JsonLdNode[] } {
  const iri = resourceIri('relationship', edge.id, baseIri);
  const vocabularyType = resolveEdgeTypeIri(edge.type, options.typeVocabulary);
  const provenance = provenanceNodes(
    'relationship',
    edge.id,
    edge.provenance,
    baseIri,
  );
  const record: { [key: string]: JsonValue } = {
    '@id': iri,
    '@type': [KG_RELATIONSHIP_CLASS, vocabularyType],
    kind: 'relationship',
    relationshipType: edge.type,
    source: { '@id': resourceIri('node', edge.source, baseIri) },
    target: { '@id': resourceIri('node', edge.target, baseIri) },
    directed: edge.directed,
    weight: edge.weight,
    confidence: edge.confidence,
    createdAt: edge.createdAt,
    updatedAt: edge.updatedAt,
  };
  const propertiesJson = jsonObjectOrEmpty(edge.properties);
  if (propertiesJson !== undefined) {
    record.propertiesJson = propertiesJson;
  }
  const metadataJson = jsonObjectOrEmpty(edge.metadata);
  if (metadataJson !== undefined) {
    record.metadataJson = metadataJson;
  }
  if (provenance.iris.length === 1) {
    record.hasProvenance = { '@id': provenance.iris[0] ?? iri };
  } else if (provenance.iris.length > 1) {
    record.hasProvenance = provenance.iris.map((value) => ({ '@id': value }));
  }
  return { node: record, provenance: provenance.nodes };
}

function exportCommunity(community: Community, baseIri: string): JsonLdNode {
  const record: { [key: string]: JsonValue } = {
    '@id': resourceIri('community', community.id, baseIri),
    '@type': KG_COMMUNITY_CLASS,
    kind: 'community',
    member: community.memberNodeIds.map((id) => ({
      '@id': resourceIri('node', id, baseIri),
    })),
  };
  if (community.label !== undefined) {
    record.label = community.label;
  }
  const propertiesJson = jsonObjectOrEmpty(community.properties);
  if (propertiesJson !== undefined) {
    record.propertiesJson = propertiesJson;
  }
  const metadataJson = jsonObjectOrEmpty(community.metadata);
  if (metadataJson !== undefined) {
    record.metadataJson = metadataJson;
  }
  return record;
}

export function exportJsonLd(
  snapshot: GraphSnapshot,
  options: JsonLdExportOptions = {},
): JsonLdDocument {
  const baseIri = options.baseIri ?? KG_BASE;
  if (baseIri.length === 0) {
    throw new JsonLdSerializationError('baseIri must not be empty.');
  }
  const graph: JsonLdNode[] = [exportMetadata(snapshot.metadata, baseIri)];
  for (const node of snapshot.nodes) {
    const exported = exportNode(node, options, baseIri);
    graph.push(exported.node, ...exported.provenance);
  }
  for (const edge of snapshot.edges) {
    const exported = exportEdge(edge, options, baseIri);
    graph.push(exported.node, ...exported.provenance);
  }
  for (const community of snapshot.communities) {
    graph.push(exportCommunity(community, baseIri));
  }
  return {
    '@context': mergeContext(options.context),
    '@graph': graph,
  };
}
