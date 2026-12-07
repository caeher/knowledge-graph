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

import { rgbToHex } from './color.js';
import type { GexfVisuals } from './options.js';
import {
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

function attvalues(element: XmlElement): Map<string, string> {
  const values = new Map<string, string>();
  for (const container of childElements(element, 'attvalues')) {
    for (const att of childElements(container, 'attvalue')) {
      const id = attribute(att, 'for');
      const value = attribute(att, 'value');
      if (id !== undefined && value !== undefined) {
        values.set(id, value);
      }
    }
  }
  return values;
}

function vizOf(element: XmlElement): {
  position?: GexfVisuals['positions'] extends infer T
    ? T extends { readonly [id: string]: infer P }
      ? P
      : never
    : never;
  color?: string;
  size?: number;
} {
  let position: { x: number; y: number; z?: number } | undefined;
  let color: string | undefined;
  let size: number | undefined;
  for (const child of childElements(element)) {
    switch (localName(child.name)) {
      case 'position': {
        const x = Number(attribute(child, 'x') ?? '0');
        const y = Number(attribute(child, 'y') ?? '0');
        const zRaw = attribute(child, 'z');
        if (zRaw === undefined) {
          position = { x, y };
        } else {
          position = { x, y, z: Number(zRaw) };
        }
        break;
      }
      case 'color': {
        color = rgbToHex({
          r: Number(attribute(child, 'r') ?? '0'),
          g: Number(attribute(child, 'g') ?? '0'),
          b: Number(attribute(child, 'b') ?? '0'),
        });
        break;
      }
      case 'size': {
        size = Number(attribute(child, 'value') ?? '0');
        break;
      }
      default:
        break;
    }
  }
  const visuals: {
    position?: { x: number; y: number; z?: number };
    color?: string;
    size?: number;
  } = {};
  if (position !== undefined) {
    visuals.position = position;
  }
  if (color !== undefined) {
    visuals.color = color;
  }
  if (size !== undefined) {
    visuals.size = size;
  }
  return visuals;
}

export interface GexfImportResult {
  readonly snapshot: GraphSnapshot;
  readonly visuals: GexfVisuals;
}

export function importGexf(xml: string): GexfImportResult {
  const root = parseXml(xml);
  if (localName(root.name) !== 'gexf') {
    throw new XmlSerializationError('GEXF root element must be <gexf>.');
  }
  const graph = findElement(root, 'graph');
  if (graph === undefined) {
    throw new XmlSerializationError('GEXF document is missing <graph>.');
  }
  const meta = findElement(root, 'meta');
  const payloadRaw = meta
    ? childElements(meta).find((child) => localName(child.name) === 'payload')
    : undefined;
  const payload = asObject(
    parseJson(payloadRaw === undefined ? '{}' : textContent(payloadRaw), {}),
  );
  const metadataValue = payload.metadata;
  const metadata: GraphMetadataInput = asObject(
    typeof metadataValue === 'object' && metadataValue !== null
      ? (metadataValue as unknown as JsonValue)
      : {},
  );
  const communitiesValue = payload.communities;
  const communities: CommunityInput[] = Array.isArray(communitiesValue)
    ? (communitiesValue as unknown as CommunityInput[])
    : [];

  const nodesContainer = childElements(graph, 'nodes')[0];
  const edgesContainer = childElements(graph, 'edges')[0];
  const positions: { [id: string]: { x: number; y: number; z?: number } } = {};
  const colors: { [id: string]: string } = {};
  const sizes: { [id: string]: number } = {};

  const nodes: NodeInput[] = (
    nodesContainer === undefined ? [] : childElements(nodesContainer, 'node')
  ).map((node) => {
    const id = attribute(node, 'id');
    if (id === undefined) {
      throw new XmlSerializationError('GEXF node is missing id.');
    }
    const values = attvalues(node);
    const viz = vizOf(node);
    if (viz.position !== undefined) {
      positions[id] = viz.position;
    }
    if (viz.color !== undefined) {
      colors[id] = viz.color;
    }
    if (viz.size !== undefined) {
      sizes[id] = viz.size;
    }
    const content = values.get('content');
    const createdAt = values.get('createdAt');
    const updatedAt = values.get('updatedAt');
    let input: NodeInput = {
      id,
      type: values.get('type') ?? 'entity',
      label: attribute(node, 'label') ?? id,
      aliases: asStringArray(parseJson(values.get('aliases') ?? '[]', [])),
      weight: Number(values.get('weight') ?? '1'),
      properties: asObject(parseJson(values.get('properties') ?? '{}', {})),
      metadata: asObject(parseJson(values.get('metadata') ?? '{}', {})),
      provenance: asProvenance(parseJson(values.get('provenance') ?? '[]', [])),
    };
    if (content !== undefined) {
      input = { ...input, content };
    }
    if (createdAt !== undefined) {
      input = { ...input, createdAt };
    }
    if (updatedAt !== undefined) {
      input = { ...input, updatedAt };
    }
    return input;
  });

  const edges: EdgeInput[] = (
    edgesContainer === undefined ? [] : childElements(edgesContainer, 'edge')
  ).map((edge) => {
    const id = attribute(edge, 'id');
    const source = attribute(edge, 'source');
    const target = attribute(edge, 'target');
    if (id === undefined || source === undefined || target === undefined) {
      throw new XmlSerializationError(
        'GEXF edge is missing id, source or target.',
      );
    }
    const values = attvalues(edge);
    const edgeType = attribute(edge, 'type');
    const directedAttr = values.get('directed');
    const directed =
      directedAttr === 'false' || edgeType === 'undirected' ? false : true;
    let input: EdgeInput = {
      id,
      source,
      target,
      type: values.get('type') ?? 'RELATED_TO',
      directed,
      weight: Number(attribute(edge, 'weight') ?? '1'),
      confidence: Number(values.get('confidence') ?? '1'),
      properties: asObject(parseJson(values.get('properties') ?? '{}', {})),
      metadata: asObject(parseJson(values.get('metadata') ?? '{}', {})),
      provenance: asProvenance(parseJson(values.get('provenance') ?? '[]', [])),
    };
    const createdAt = values.get('createdAt');
    const updatedAt = values.get('updatedAt');
    if (createdAt !== undefined) {
      input = { ...input, createdAt };
    }
    if (updatedAt !== undefined) {
      input = { ...input, updatedAt };
    }
    return input;
  });

  const visuals: GexfVisuals = {
    ...(Object.keys(positions).length > 0 ? { positions } : {}),
    ...(Object.keys(colors).length > 0 ? { colors } : {}),
    ...(Object.keys(sizes).length > 0 ? { sizes } : {}),
  };

  return {
    snapshot: normalizeGraphSnapshotInput({
      metadata,
      nodes,
      edges,
      communities,
    }),
    visuals,
  };
}

export { UnsafeXmlError, XmlSerializationError } from './xml.js';
