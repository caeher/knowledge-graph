import type { GraphSnapshot } from '@caeher/knowledge-graph-graph-model';

import {
  filterSnapshot,
  type GraphmlExportOptions,
  type SerializationReport,
} from './options.js';
import { escapeXml, replaceIllegalCharacters } from './xml.js';

export interface GraphmlExportResult {
  readonly xml: string;
  readonly report: SerializationReport;
}

function jsonData(value: unknown): string {
  return escapeXml(JSON.stringify(value));
}

function data(key: string, value: string): string {
  return `<data key="${escapeXml(key)}">${value}</data>`;
}

function keyDecl(
  id: string,
  domain: 'graph' | 'node' | 'edge',
  name: string,
  type: 'string' | 'double' | 'boolean' | 'long',
): string {
  return `<key id="${id}" for="${domain}" attr.name="${escapeXml(name)}" attr.type="${type}"/>`;
}

export function exportGraphml(
  snapshot: GraphSnapshot,
  options: GraphmlExportOptions = {},
): GraphmlExportResult {
  const filtered = filterSnapshot(snapshot, options);
  const graph = filtered.snapshot;
  const includeMetrics = options.includeMetrics !== false;
  const metricNames = new Set<string>();
  if (includeMetrics && options.metrics !== undefined) {
    for (const values of Object.values(options.metrics)) {
      for (const name of Object.keys(values)) {
        metricNames.add(name);
      }
    }
  }
  const metrics = [...metricNames].sort();
  const keys = [
    keyDecl('d_title', 'graph', 'title', 'string'),
    keyDecl('d_description', 'graph', 'description', 'string'),
    keyDecl('d_schemaVersion', 'graph', 'schemaVersion', 'string'),
    keyDecl('d_createdAt', 'graph', 'createdAt', 'string'),
    keyDecl('d_updatedAt', 'graph', 'updatedAt', 'string'),
    keyDecl('d_properties', 'graph', 'properties', 'string'),
    keyDecl('d_communities', 'graph', 'communities', 'string'),
    keyDecl('d_label', 'node', 'label', 'string'),
    keyDecl('d_type', 'node', 'type', 'string'),
    keyDecl('d_aliases', 'node', 'aliases', 'string'),
    keyDecl('d_content', 'node', 'content', 'string'),
    keyDecl('d_weight', 'node', 'weight', 'double'),
    keyDecl('d_nodeProperties', 'node', 'properties', 'string'),
    keyDecl('d_nodeMetadata', 'node', 'metadata', 'string'),
    keyDecl('d_nodeProvenance', 'node', 'provenance', 'string'),
    keyDecl('d_nodeCreatedAt', 'node', 'createdAt', 'string'),
    keyDecl('d_nodeUpdatedAt', 'node', 'updatedAt', 'string'),
    keyDecl('d_edgeType', 'edge', 'type', 'string'),
    keyDecl('d_edgeWeight', 'edge', 'weight', 'double'),
    keyDecl('d_confidence', 'edge', 'confidence', 'double'),
    keyDecl('d_directed', 'edge', 'directed', 'boolean'),
    keyDecl('d_edgeProperties', 'edge', 'properties', 'string'),
    keyDecl('d_edgeMetadata', 'edge', 'metadata', 'string'),
    keyDecl('d_edgeProvenance', 'edge', 'provenance', 'string'),
    keyDecl('d_edgeCreatedAt', 'edge', 'createdAt', 'string'),
    keyDecl('d_edgeUpdatedAt', 'edge', 'updatedAt', 'string'),
    ...metrics.map((name, index) =>
      keyDecl(`d_metric_${String(index)}`, 'node', `metric:${name}`, 'double'),
    ),
  ];

  const graphData: string[] = [
    data('d_schemaVersion', escapeXml(graph.metadata.schemaVersion)),
    data('d_createdAt', escapeXml(graph.metadata.createdAt)),
    data('d_updatedAt', escapeXml(graph.metadata.updatedAt)),
    data('d_properties', jsonData(graph.metadata.properties)),
    data('d_communities', jsonData([...graph.communities])),
  ];
  if (graph.metadata.title !== undefined) {
    graphData.push(data('d_title', escapeXml(graph.metadata.title)));
  }
  if (graph.metadata.description !== undefined) {
    graphData.push(
      data('d_description', escapeXml(graph.metadata.description)),
    );
  }

  const nodes = graph.nodes.map((node) => {
    const body = [
      data('d_label', escapeXml(node.label)),
      data('d_type', escapeXml(node.type)),
      data('d_aliases', jsonData([...node.aliases])),
      data('d_weight', String(node.weight)),
      data('d_nodeProperties', jsonData(node.properties)),
      data('d_nodeMetadata', jsonData(node.metadata)),
      data('d_nodeProvenance', jsonData([...node.provenance])),
      data('d_nodeCreatedAt', escapeXml(node.createdAt)),
      data('d_nodeUpdatedAt', escapeXml(node.updatedAt)),
    ];
    if (node.content !== undefined) {
      body.push(data('d_content', escapeXml(node.content)));
    }
    if (includeMetrics && options.metrics !== undefined) {
      const values = options.metrics[node.id];
      if (values !== undefined) {
        for (const [index, name] of metrics.entries()) {
          const metric = values[name];
          if (metric !== undefined && Number.isFinite(metric)) {
            body.push(data(`d_metric_${String(index)}`, String(metric)));
          }
        }
      }
    }
    return `<node id="${escapeXml(node.id)}">${body.join('')}</node>`;
  });

  const edges = graph.edges.map((edge) => {
    const body = [
      data('d_edgeType', escapeXml(edge.type)),
      data('d_edgeWeight', String(edge.weight)),
      data('d_confidence', String(edge.confidence)),
      data('d_directed', edge.directed ? 'true' : 'false'),
      data('d_edgeProperties', jsonData(edge.properties)),
      data('d_edgeMetadata', jsonData(edge.metadata)),
      data('d_edgeProvenance', jsonData([...edge.provenance])),
      data('d_edgeCreatedAt', escapeXml(edge.createdAt)),
      data('d_edgeUpdatedAt', escapeXml(edge.updatedAt)),
    ];
    return `<edge id="${escapeXml(edge.id)}" source="${escapeXml(edge.source)}" target="${escapeXml(edge.target)}" directed="${edge.directed ? 'true' : 'false'}">${body.join('')}</edge>`;
  });

  const raw = `<?xml version="1.0" encoding="UTF-8"?>\n<graphml xmlns="http://graphml.graphdrawing.org/xmlns" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://graphml.graphdrawing.org/xmlns http://graphml.graphdrawing.org/xmlns/1.0/graphml.xsd">${keys.join('')}<graph id="G" edgedefault="directed">${graphData.join('')}${nodes.join('')}${edges.join('')}</graph></graphml>`;
  const xml = replaceIllegalCharacters(raw);
  const losses = [...filtered.report.losses];
  if (xml !== raw) {
    losses.push({
      code: 'characters-replaced',
      message:
        'XML cannot store some control characters; U+FFFD replaces them.',
    });
  }
  return { xml, report: { losses } };
}
