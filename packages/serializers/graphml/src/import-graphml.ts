import {
  normalizeGraphSnapshotInput,
  type CommunityInput,
  type GraphMetadataInput,
  type GraphSnapshot,
  type JsonValue,
} from '@caeher/knowledge-graph-graph-model';

import type { NodeMetricsMap } from './options.js';
import {
  createEdgeReader,
  isJsonObject,
  metricsFromRecord,
  nodeFromRecord,
  parseJson,
  typedValue,
  type RawRecord,
} from './records.js';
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

export interface GraphmlImportResult {
  readonly snapshot: GraphSnapshot;
  /** Métricas por nodo que acompañaban a la exportación. */
  readonly metrics: NodeMetricsMap;
}

interface Key {
  readonly name: string;
  readonly type: string | undefined;
  readonly domain: string;
  readonly fallback: string | undefined;
}

function readKeys(root: XmlElement): ReadonlyMap<string, Key> {
  const keys = new Map<string, Key>();
  for (const element of childElements(root, 'key')) {
    const id = attribute(element, 'id');
    const name = attribute(element, 'attr.name');
    // Sin nombre son datos propios de una herramienta, como el dibujo de yEd.
    if (id !== undefined && name !== undefined) {
      const fallback = childElements(element, 'default')[0];
      keys.set(id, {
        name,
        type: attribute(element, 'attr.type'),
        domain: attribute(element, 'for') ?? 'all',
        fallback: fallback === undefined ? undefined : textContent(fallback),
      });
    }
  }
  return keys;
}

function readRecord(
  element: XmlElement,
  keys: ReadonlyMap<string, Key>,
  domain: string,
): Map<string, JsonValue> {
  const record = new Map<string, JsonValue>();
  for (const key of keys.values()) {
    if (
      key.fallback !== undefined &&
      (key.domain === domain || key.domain === 'all')
    ) {
      record.set(key.name, typedValue(key.fallback, key.type));
    }
  }
  for (const child of childElements(element, 'data')) {
    const key = keys.get(attribute(child, 'key') ?? '');
    if (key !== undefined) {
      record.set(key.name, typedValue(textContent(child), key.type));
    }
  }
  return record;
}

interface EdgeEntry {
  readonly element: XmlElement;
  readonly directed: boolean;
}

/** Reúne también el contenido de los grupos, que son grafos dentro de un nodo. */
function collect(
  graph: XmlElement,
  nodes: XmlElement[],
  edges: EdgeEntry[],
): void {
  const directed = attribute(graph, 'edgedefault') !== 'undirected';
  for (const node of childElements(graph, 'node')) {
    nodes.push(node);
    for (const nested of childElements(node, 'graph')) {
      collect(nested, nodes, edges);
    }
  }
  for (const element of childElements(graph, 'edge')) {
    const own = attribute(element, 'directed');
    edges.push({
      element,
      directed: own === undefined ? directed : own !== 'false',
    });
  }
}

function drawnLabel(node: XmlElement): string | undefined {
  for (const data of childElements(node, 'data')) {
    const label = findElement(data, 'NodeLabel');
    const text = label === undefined ? '' : textContent(label).trim();
    if (text !== '') {
      return text;
    }
  }
  return undefined;
}

function readMetadata(record: RawRecord): GraphMetadataInput {
  const properties = parseJson(record.get('properties'));
  const texts = [
    'title',
    'description',
    'schemaVersion',
    'createdAt',
    'updatedAt',
  ].filter((name) => record.has(name));
  return {
    ...Object.fromEntries(
      texts.map((name) => [name, String(record.get(name))]),
    ),
    ...(isJsonObject(properties) ? { properties } : {}),
  };
}

export function importGraphmlWithMetrics(xml: string): GraphmlImportResult {
  const root = parseXml(xml);
  if (localName(root.name) !== 'graphml') {
    throw new XmlSerializationError('GraphML root element must be <graphml>.');
  }
  const graph = childElements(root, 'graph')[0];
  if (graph === undefined) {
    throw new XmlSerializationError('GraphML document is missing <graph>.');
  }
  const keys = readKeys(root);
  const nodeElements: XmlElement[] = [];
  const edgeEntries: EdgeEntry[] = [];
  collect(graph, nodeElements, edgeEntries);

  const metrics: [string, { readonly [name: string]: number }][] = [];
  const nodes = nodeElements.map((element) => {
    const id = attribute(element, 'id');
    if (id === undefined) {
      throw new XmlSerializationError('GraphML node is missing id.');
    }
    const record = readRecord(element, keys, 'node');
    const values = metricsFromRecord(record);
    if (values !== undefined) {
      metrics.push([id, values]);
    }
    return nodeFromRecord(id, record, drawnLabel(element));
  });

  const readEdge = createEdgeReader(
    edgeEntries.map(({ element }) => attribute(element, 'id')),
  );
  const edges = edgeEntries.map(({ element, directed }) => {
    const source = attribute(element, 'source');
    const target = attribute(element, 'target');
    if (source === undefined || target === undefined) {
      throw new XmlSerializationError(
        'GraphML edge is missing source or target.',
      );
    }
    const record = readRecord(element, keys, 'edge');
    // La exportación propia repite la dirección como dato para otras herramientas.
    record.delete('directed');
    return readEdge(
      { id: attribute(element, 'id'), source, target, directed },
      record,
    );
  });

  const graphRecord = readRecord(graph, keys, 'graph');
  const communities = parseJson(graphRecord.get('communities'));
  return {
    snapshot: normalizeGraphSnapshotInput({
      metadata: readMetadata(graphRecord),
      nodes,
      edges,
      communities: Array.isArray(communities)
        ? (communities as unknown as CommunityInput[])
        : [],
    }),
    metrics: Object.fromEntries(metrics),
  };
}

export function importGraphml(xml: string): GraphSnapshot {
  return importGraphmlWithMetrics(xml).snapshot;
}

export { UnsafeXmlError, XmlSerializationError };
