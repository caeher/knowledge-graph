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
} from '@knowledge-graph/graph-model';

import {
  UnsafeXmlError,
  XmlSerializationError,
  attribute,
  childElements,
  findElement,
  localName,
  parseXml,
  textContent,
  type XmlElement,
} from './xml.js';

function parseJson(value: string, fallback: JsonValue): JsonValue {
  if (value.length === 0) {
    return fallback;
  }
  try {
    return JSON.parse(value) as JsonValue;
  } catch {
    return fallback;
  }
}

function asObject(value: JsonValue): JsonObject {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value;
  }
  return {};
}

function asStringArray(value: JsonValue): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string');
}

function asProvenance(value: JsonValue): ProvenanceInput[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const items: ProvenanceInput[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      continue;
    }
    if (typeof item.origin !== 'string') {
      continue;
    }
    items.push(item as unknown as ProvenanceInput);
  }
  return items;
}

function dataMap(element: XmlElement): Map<string, string> {
  const values = new Map<string, string>();
  for (const child of childElements(element, 'data')) {
    const key = attribute(child, 'key');
    if (key !== undefined) {
      values.set(key, textContent(child));
    }
  }
  return values;
}

function keyNames(root: XmlElement): Map<string, string> {
  const names = new Map<string, string>();
  for (const key of childElements(root, 'key')) {
    const id = attribute(key, 'id');
    const name = attribute(key, 'attr.name');
    if (id !== undefined && name !== undefined) {
      names.set(id, name);
    }
  }
  return names;
}

function read(
  data: Map<string, string>,
  names: Map<string, string>,
  key: string,
  attrName: string,
): string | undefined {
  const byKey = data.get(key);
  if (byKey !== undefined) {
    return byKey;
  }
  for (const [id, name] of names) {
    if (name === attrName) {
      const value = data.get(id);
      if (value !== undefined) {
        return value;
      }
    }
  }
  return undefined;
}

export function importGraphml(xml: string): GraphSnapshot {
  const root = parseXml(xml);
  if (localName(root.name) !== 'graphml') {
    throw new XmlSerializationError('GraphML root element must be <graphml>.');
  }
  const graph = findElement(root, 'graph');
  if (graph === undefined) {
    throw new XmlSerializationError('GraphML document is missing <graph>.');
  }
  const names = keyNames(root);
  const graphData = dataMap(graph);
  const title = read(graphData, names, 'd_title', 'title');
  const description = read(graphData, names, 'd_description', 'description');
  const schemaVersion = read(
    graphData,
    names,
    'd_schemaVersion',
    'schemaVersion',
  );
  const createdAt = read(graphData, names, 'd_createdAt', 'createdAt');
  const updatedAt = read(graphData, names, 'd_updatedAt', 'updatedAt');
  let metadata: GraphMetadataInput = {
    properties: asObject(
      parseJson(
        read(graphData, names, 'd_properties', 'properties') ?? '{}',
        {},
      ),
    ),
  };
  if (schemaVersion !== undefined) {
    metadata = { ...metadata, schemaVersion };
  }
  if (createdAt !== undefined) {
    metadata = { ...metadata, createdAt };
  }
  if (updatedAt !== undefined) {
    metadata = { ...metadata, updatedAt };
  }
  if (title !== undefined) {
    metadata = { ...metadata, title };
  }
  if (description !== undefined) {
    metadata = { ...metadata, description };
  }

  const nodes: NodeInput[] = childElements(graph, 'node').map((node) => {
    const id = attribute(node, 'id');
    if (id === undefined) {
      throw new XmlSerializationError('GraphML node is missing id.');
    }
    const data = dataMap(node);
    const content = read(data, names, 'd_content', 'content');
    const nodeCreatedAt = read(data, names, 'd_nodeCreatedAt', 'createdAt');
    const nodeUpdatedAt = read(data, names, 'd_nodeUpdatedAt', 'updatedAt');
    let input: NodeInput = {
      id,
      type: read(data, names, 'd_type', 'type') ?? 'entity',
      label: read(data, names, 'd_label', 'label') ?? id,
      aliases: asStringArray(
        parseJson(read(data, names, 'd_aliases', 'aliases') ?? '[]', []),
      ),
      weight: Number(read(data, names, 'd_weight', 'weight') ?? '1'),
      properties: asObject(
        parseJson(
          read(data, names, 'd_nodeProperties', 'properties') ?? '{}',
          {},
        ),
      ),
      metadata: asObject(
        parseJson(read(data, names, 'd_nodeMetadata', 'metadata') ?? '{}', {}),
      ),
      provenance: asProvenance(
        parseJson(
          read(data, names, 'd_nodeProvenance', 'provenance') ?? '[]',
          [],
        ),
      ),
    };
    if (content !== undefined) {
      input = { ...input, content };
    }
    if (nodeCreatedAt !== undefined) {
      input = { ...input, createdAt: nodeCreatedAt };
    }
    if (nodeUpdatedAt !== undefined) {
      input = { ...input, updatedAt: nodeUpdatedAt };
    }
    return input;
  });

  const edges: EdgeInput[] = childElements(graph, 'edge').map((edge) => {
    const id = attribute(edge, 'id');
    const source = attribute(edge, 'source');
    const target = attribute(edge, 'target');
    if (id === undefined || source === undefined || target === undefined) {
      throw new XmlSerializationError(
        'GraphML edge is missing id, source or target.',
      );
    }
    const data = dataMap(edge);
    const directedAttr = attribute(edge, 'directed');
    const directedData = read(data, names, 'd_directed', 'directed');
    const directed =
      directedAttr === 'false' || directedData === 'false' ? false : true;
    let input: EdgeInput = {
      id,
      source,
      target,
      type: read(data, names, 'd_edgeType', 'type') ?? 'RELATED_TO',
      directed,
      weight: Number(read(data, names, 'd_edgeWeight', 'weight') ?? '1'),
      confidence: Number(
        read(data, names, 'd_confidence', 'confidence') ?? '1',
      ),
      properties: asObject(
        parseJson(
          read(data, names, 'd_edgeProperties', 'properties') ?? '{}',
          {},
        ),
      ),
      metadata: asObject(
        parseJson(read(data, names, 'd_edgeMetadata', 'metadata') ?? '{}', {}),
      ),
      provenance: asProvenance(
        parseJson(
          read(data, names, 'd_edgeProvenance', 'provenance') ?? '[]',
          [],
        ),
      ),
    };
    const edgeCreatedAt = read(data, names, 'd_edgeCreatedAt', 'createdAt');
    const edgeUpdatedAt = read(data, names, 'd_edgeUpdatedAt', 'updatedAt');
    if (edgeCreatedAt !== undefined) {
      input = { ...input, createdAt: edgeCreatedAt };
    }
    if (edgeUpdatedAt !== undefined) {
      input = { ...input, updatedAt: edgeUpdatedAt };
    }
    return input;
  });

  const communitiesJson = parseJson(
    read(graphData, names, 'd_communities', 'communities') ?? '[]',
    [],
  );
  const communities: CommunityInput[] = Array.isArray(communitiesJson)
    ? (communitiesJson as unknown as CommunityInput[])
    : [];

  return normalizeGraphSnapshotInput({
    metadata,
    nodes,
    edges,
    communities,
  });
}

export { UnsafeXmlError, XmlSerializationError };
