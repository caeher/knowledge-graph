import {
  normalizeGraphSnapshotInput,
  type CommunityInput,
  type GraphMetadataInput,
  type GraphSnapshot,
  type JsonValue,
} from '@caeher/knowledge-graph-graph-model';

import { rgbToHex } from './color.js';
import type { GexfPosition, GexfVisuals, NodeMetricsMap } from './options.js';
import {
  createEdgeReader,
  isJsonObject,
  metricsFromRecord,
  nodeFromRecord,
  parseJson,
  typedValue,
} from './records.js';
import {
  XmlSerializationError,
  attribute,
  childElements,
  localName,
  parseXml,
  textContent,
  type XmlElement,
} from './xml.js';

export interface GexfImportResult {
  readonly snapshot: GraphSnapshot;
  readonly visuals: GexfVisuals;
  /** Métricas por nodo que acompañaban a la exportación. */
  readonly metrics: NodeMetricsMap;
}

interface AttributeDefinition {
  readonly title: string;
  readonly type: string | undefined;
  readonly fallback: string | undefined;
}

type Definitions = ReadonlyMap<string, AttributeDefinition>;

function readDefinitions(graph: XmlElement, domain: string): Definitions {
  const definitions = new Map<string, AttributeDefinition>();
  for (const group of childElements(graph, 'attributes')) {
    if (attribute(group, 'class') !== domain) {
      continue;
    }
    for (const element of childElements(group, 'attribute')) {
      const id = attribute(element, 'id');
      if (id !== undefined) {
        const fallback = childElements(element, 'default')[0];
        definitions.set(id, {
          title: attribute(element, 'title') ?? id,
          type: attribute(element, 'type'),
          fallback: fallback === undefined ? undefined : textContent(fallback),
        });
      }
    }
  }
  return definitions;
}

function readRecord(
  element: XmlElement,
  definitions: Definitions,
): Map<string, JsonValue> {
  const record = new Map<string, JsonValue>();
  for (const { title, type, fallback } of definitions.values()) {
    if (fallback !== undefined) {
      record.set(title, typedValue(fallback, type));
    }
  }
  for (const group of childElements(element, 'attvalues')) {
    for (const item of childElements(group, 'attvalue')) {
      const id = attribute(item, 'for') ?? attribute(item, 'id');
      const value = attribute(item, 'value');
      if (id !== undefined && value !== undefined) {
        const definition = definitions.get(id);
        record.set(
          definition?.title ?? id,
          typedValue(value, definition?.type),
        );
      }
    }
  }
  return record;
}

function numberAttribute(element: XmlElement, name: string): number {
  return Number(attribute(element, name) ?? '0');
}

function positionOf(element: XmlElement): GexfPosition {
  const position = {
    x: numberAttribute(element, 'x'),
    y: numberAttribute(element, 'y'),
  };
  return attribute(element, 'z') === undefined
    ? position
    : { ...position, z: numberAttribute(element, 'z') };
}

/** Reúne también los elementos anidados en una jerarquía de nodos. */
function collect(
  parent: XmlElement,
  group: 'nodes' | 'edges',
  name: 'node' | 'edge',
): XmlElement[] {
  const found: XmlElement[] = [];
  const visit = (element: XmlElement): void => {
    for (const container of childElements(element, group)) {
      found.push(...childElements(container, name));
    }
    for (const container of childElements(element, 'nodes')) {
      childElements(container, 'node').forEach(visit);
    }
  };
  visit(parent);
  return found;
}

function readMetadata(
  meta: XmlElement | undefined,
  stored: JsonValue | undefined,
): GraphMetadataInput {
  if (isJsonObject(stored)) {
    return stored;
  }
  const description = meta && childElements(meta, 'description')[0];
  const text = description === undefined ? '' : textContent(description).trim();
  return text === '' ? {} : { description: text };
}

export function importGexf(xml: string): GexfImportResult {
  const root = parseXml(xml);
  if (localName(root.name) !== 'gexf') {
    throw new XmlSerializationError('GEXF root element must be <gexf>.');
  }
  const graph = childElements(root, 'graph')[0];
  if (graph === undefined) {
    throw new XmlSerializationError('GEXF document is missing <graph>.');
  }
  const meta = childElements(root, 'meta')[0];
  const payloadElement = meta && childElements(meta, 'payload')[0];
  const parsed = payloadElement && parseJson(textContent(payloadElement));
  const payload = isJsonObject(parsed) ? parsed : {};
  const communities = payload['communities'];

  const positions: [string, GexfPosition][] = [];
  const colors: [string, string][] = [];
  const sizes: [string, number][] = [];
  const metrics: [string, { readonly [name: string]: number }][] = [];

  const nodeDefinitions = readDefinitions(graph, 'node');
  const nodes = collect(graph, 'nodes', 'node').map((element) => {
    const id = attribute(element, 'id');
    if (id === undefined) {
      throw new XmlSerializationError('GEXF node is missing id.');
    }
    for (const item of childElements(element, 'position')) {
      positions.push([id, positionOf(item)]);
    }
    for (const item of childElements(element, 'color')) {
      colors.push([
        id,
        attribute(item, 'hex') ??
          rgbToHex({
            r: numberAttribute(item, 'r'),
            g: numberAttribute(item, 'g'),
            b: numberAttribute(item, 'b'),
          }),
      ]);
    }
    for (const item of childElements(element, 'size')) {
      sizes.push([id, numberAttribute(item, 'value')]);
    }
    const record = readRecord(element, nodeDefinitions);
    const values = metricsFromRecord(record);
    if (values !== undefined) {
      metrics.push([id, values]);
    }
    const label = attribute(element, 'label');
    if (label !== undefined) {
      record.set('label', label);
    }
    return nodeFromRecord(id, record);
  });

  const edgeDefinitions = readDefinitions(graph, 'edge');
  // El estándar considera no dirigidas las relaciones que no dicen nada.
  const defaultType = attribute(graph, 'defaultedgetype') ?? 'undirected';
  const edgeElements = collect(graph, 'edges', 'edge');
  const readEdge = createEdgeReader(
    edgeElements.map((element) => attribute(element, 'id')),
  );
  const edges = edgeElements.map((element) => {
    const source = attribute(element, 'source');
    const target = attribute(element, 'target');
    if (source === undefined || target === undefined) {
      throw new XmlSerializationError('GEXF edge is missing source or target.');
    }
    const record = readRecord(element, edgeDefinitions);
    record.delete('directed');
    const weight = attribute(element, 'weight');
    if (weight !== undefined) {
      record.set('weight', weight);
    }
    const kind = attribute(element, 'kind') ?? attribute(element, 'label');
    if (kind !== undefined && !record.has('type')) {
      record.set('type', kind);
    }
    return readEdge(
      {
        id: attribute(element, 'id'),
        source,
        target,
        directed: (attribute(element, 'type') ?? defaultType) === 'directed',
      },
      record,
    );
  });

  return {
    snapshot: normalizeGraphSnapshotInput({
      metadata: readMetadata(meta, payload['metadata']),
      nodes,
      edges,
      communities: Array.isArray(communities)
        ? (communities as unknown as CommunityInput[])
        : [],
    }),
    visuals: {
      ...(positions.length > 0
        ? { positions: Object.fromEntries(positions) }
        : {}),
      ...(colors.length > 0 ? { colors: Object.fromEntries(colors) } : {}),
      ...(sizes.length > 0 ? { sizes: Object.fromEntries(sizes) } : {}),
    },
    metrics: Object.fromEntries(metrics),
  };
}

export { UnsafeXmlError, XmlSerializationError } from './xml.js';
