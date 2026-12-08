import type { GraphSnapshot } from '@caeher/knowledge-graph-graph-model';

import { stringifyCsv } from './csv.js';
import {
  DEFAULT_COMMUNITY_COLUMNS,
  DEFAULT_EDGE_COLUMNS,
  DEFAULT_NODE_COLUMNS,
  columnName,
  filterSnapshot,
  type CsvExportOptions,
  type SerializationReport,
} from './options.js';

export interface CsvExportResult {
  readonly nodesCsv: string;
  readonly edgesCsv: string;
  readonly communitiesCsv: string;
  readonly metadataJson: string;
  readonly report: SerializationReport;
}

function jsonCell(value: unknown): string {
  return JSON.stringify(value);
}

export function exportCsv(
  snapshot: GraphSnapshot,
  options: CsvExportOptions = {},
): CsvExportResult {
  const filtered = filterSnapshot(snapshot, options);
  const graph = filtered.snapshot;
  const includeMetrics = options.includeMetrics !== false;
  const nodeMap = options.columns?.nodes;
  const edgeMap = options.columns?.edges;
  const communityMap = options.columns?.communities;
  const metricNames = new Set<string>();
  if (includeMetrics && options.metrics !== undefined) {
    for (const values of Object.values(options.metrics)) {
      for (const name of Object.keys(values)) {
        metricNames.add(name);
      }
    }
  }
  const metricHeaders = [...metricNames].sort().map((name) => `metric:${name}`);

  const nodeHeader = [
    columnName(nodeMap, 'id', DEFAULT_NODE_COLUMNS.id),
    columnName(nodeMap, 'label', DEFAULT_NODE_COLUMNS.label),
    columnName(nodeMap, 'type', DEFAULT_NODE_COLUMNS.type),
    columnName(nodeMap, 'weight', DEFAULT_NODE_COLUMNS.weight),
    columnName(nodeMap, 'aliases', DEFAULT_NODE_COLUMNS.aliases),
    columnName(nodeMap, 'content', DEFAULT_NODE_COLUMNS.content),
    columnName(nodeMap, 'properties', DEFAULT_NODE_COLUMNS.properties),
    columnName(nodeMap, 'metadata', DEFAULT_NODE_COLUMNS.metadata),
    columnName(nodeMap, 'provenance', DEFAULT_NODE_COLUMNS.provenance),
    columnName(nodeMap, 'createdAt', DEFAULT_NODE_COLUMNS.createdAt),
    columnName(nodeMap, 'updatedAt', DEFAULT_NODE_COLUMNS.updatedAt),
    ...metricHeaders,
  ];
  const nodeRows = [
    nodeHeader,
    ...graph.nodes.map((node) => {
      const metrics = options.metrics?.[node.id];
      return [
        node.id,
        node.label,
        node.type,
        String(node.weight),
        jsonCell([...node.aliases]),
        node.content ?? '',
        jsonCell(node.properties),
        jsonCell(node.metadata),
        jsonCell([...node.provenance]),
        node.createdAt,
        node.updatedAt,
        ...metricHeaders.map((header) => {
          const name = header.slice('metric:'.length);
          const value = metrics?.[name];
          return value === undefined || !Number.isFinite(value)
            ? ''
            : String(value);
        }),
      ];
    }),
  ];

  const edgeHeader = [
    columnName(edgeMap, 'id', DEFAULT_EDGE_COLUMNS.id),
    columnName(edgeMap, 'source', DEFAULT_EDGE_COLUMNS.source),
    columnName(edgeMap, 'target', DEFAULT_EDGE_COLUMNS.target),
    columnName(edgeMap, 'type', DEFAULT_EDGE_COLUMNS.type),
    columnName(edgeMap, 'directed', DEFAULT_EDGE_COLUMNS.directed),
    columnName(edgeMap, 'weight', DEFAULT_EDGE_COLUMNS.weight),
    columnName(edgeMap, 'confidence', DEFAULT_EDGE_COLUMNS.confidence),
    columnName(edgeMap, 'properties', DEFAULT_EDGE_COLUMNS.properties),
    columnName(edgeMap, 'metadata', DEFAULT_EDGE_COLUMNS.metadata),
    columnName(edgeMap, 'provenance', DEFAULT_EDGE_COLUMNS.provenance),
    columnName(edgeMap, 'createdAt', DEFAULT_EDGE_COLUMNS.createdAt),
    columnName(edgeMap, 'updatedAt', DEFAULT_EDGE_COLUMNS.updatedAt),
  ];
  const edgeRows = [
    edgeHeader,
    ...graph.edges.map((edge) => [
      edge.id,
      edge.source,
      edge.target,
      edge.type,
      edge.directed ? 'Directed' : 'Undirected',
      String(edge.weight),
      String(edge.confidence),
      jsonCell(edge.properties),
      jsonCell(edge.metadata),
      jsonCell([...edge.provenance]),
      edge.createdAt,
      edge.updatedAt,
    ]),
  ];

  const communityHeader = [
    columnName(communityMap, 'id', DEFAULT_COMMUNITY_COLUMNS.id),
    columnName(communityMap, 'label', DEFAULT_COMMUNITY_COLUMNS.label),
    columnName(
      communityMap,
      'memberNodeIds',
      DEFAULT_COMMUNITY_COLUMNS.memberNodeIds,
    ),
    columnName(
      communityMap,
      'properties',
      DEFAULT_COMMUNITY_COLUMNS.properties,
    ),
    columnName(communityMap, 'metadata', DEFAULT_COMMUNITY_COLUMNS.metadata),
  ];
  const communityRows = [
    communityHeader,
    ...graph.communities.map((community) => [
      community.id,
      community.label ?? '',
      jsonCell([...community.memberNodeIds]),
      jsonCell(community.properties),
      jsonCell(community.metadata),
    ]),
  ];

  const losses = [...filtered.report.losses];
  if (
    graph.nodes.some((node) => node.content === '' || node.label === '') ||
    graph.communities.some((community) => community.label === '')
  ) {
    losses.push({
      code: 'empty-text',
      message: 'CSV cannot tell an empty text from a missing one.',
    });
  }

  return {
    nodesCsv: stringifyCsv(nodeRows),
    edgesCsv: stringifyCsv(edgeRows),
    communitiesCsv: stringifyCsv(communityRows),
    metadataJson: JSON.stringify(graph.metadata),
    report: { losses },
  };
}
