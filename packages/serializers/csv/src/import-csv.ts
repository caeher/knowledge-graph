import {
  normalizeGraphSnapshotInput,
  type CommunityInput,
  type GraphSnapshot,
  type JsonValue,
} from '@caeher/knowledge-graph-graph-model';

import { parseCsv, rowsToObjects } from './csv.js';
import {
  DEFAULT_COMMUNITY_COLUMNS,
  DEFAULT_EDGE_COLUMNS,
  DEFAULT_NODE_COLUMNS,
  type CsvColumnMapping,
  type NodeMetricsMap,
} from './options.js';
import {
  createEdgeReader,
  isJsonObject,
  metricsFromRecord,
  nodeFromRecord,
  parseJson,
} from './records.js';

export interface CsvImportInput {
  readonly nodesCsv: string;
  readonly edgesCsv: string;
  readonly communitiesCsv?: string;
  readonly metadataJson?: string;
  readonly columns?: CsvColumnMapping;
}

export interface CsvImportResult {
  readonly snapshot: GraphSnapshot;
  /** Métricas por nodo leídas de las columnas `metric:*`. */
  readonly metrics: NodeMetricsMap;
}

/** Filas por nombre de campo; una celda vacía equivale a un dato ausente. */
function readRecords(
  csv: string,
  defaults: { readonly [field: string]: string },
  mapping: { readonly [field: string]: string } = {},
): Map<string, JsonValue>[] {
  const fields = new Map(
    Object.entries({ ...defaults, ...mapping }).map(([field, column]) => [
      column,
      field,
    ]),
  );
  return rowsToObjects(parseCsv(csv)).map(
    (row) =>
      new Map(
        Object.entries(row)
          .filter(([, value]) => value !== '')
          .map(([column, value]) => [fields.get(column) ?? column, value]),
      ),
  );
}

function take(
  record: Map<string, JsonValue>,
  name: string,
): string | undefined {
  const value = record.get(name);
  record.delete(name);
  return value === undefined ? undefined : String(value);
}

function required(
  record: Map<string, JsonValue>,
  name: string,
  kind: string,
): string {
  const value = take(record, name);
  if (value === undefined) {
    throw new Error(`CSV ${kind} row is missing "${name}".`);
  }
  return value;
}

const DIRECTION = /^(directed|undirected|mutual|true|false)$/i;

/**
 * `Type` indica la dirección, como en Gephi. Las exportaciones antiguas lo
 * usaban para el tipo de relación y tenían una columna `Directed` aparte.
 */
function readDirection(record: Map<string, JsonValue>): boolean {
  let direction = take(record, 'directed');
  if (direction !== undefined && !DIRECTION.test(direction)) {
    if (!record.has('type')) {
      record.set('type', direction);
    }
    direction = take(record, 'Directed');
  }
  return !/^(undirected|mutual|false)$/i.test(direction ?? 'directed');
}

export function importCsvWithMetrics(input: CsvImportInput): CsvImportResult {
  const metrics: [string, { readonly [name: string]: number }][] = [];
  const nodes = readRecords(
    input.nodesCsv,
    DEFAULT_NODE_COLUMNS,
    input.columns?.nodes,
  ).map((record) => {
    const id = required(record, 'id', 'node');
    const values = metricsFromRecord(record);
    if (values !== undefined) {
      metrics.push([id, values]);
    }
    return nodeFromRecord(id, record);
  });

  const edgeRecords = readRecords(
    input.edgesCsv,
    DEFAULT_EDGE_COLUMNS,
    input.columns?.edges,
  );
  const readEdge = createEdgeReader(
    edgeRecords.map((record) =>
      record.has('id') ? String(record.get('id')) : undefined,
    ),
  );
  const edges = edgeRecords.map((record) =>
    readEdge(
      {
        id: take(record, 'id'),
        source: required(record, 'source', 'edge'),
        target: required(record, 'target', 'edge'),
        directed: readDirection(record),
      },
      record,
    ),
  );

  const communities = readRecords(
    input.communitiesCsv ?? '',
    DEFAULT_COMMUNITY_COLUMNS,
    input.columns?.communities,
  ).map((record): CommunityInput => {
    const label = take(record, 'label');
    const members = parseJson(record.get('memberNodeIds') ?? '[]');
    const properties = parseJson(record.get('properties'));
    const metadata = parseJson(record.get('metadata'));
    if (!Array.isArray(members)) {
      throw new Error('CSV community members must be a JSON array of ids.');
    }
    return {
      id: required(record, 'id', 'community'),
      memberNodeIds: members.map(String),
      ...(isJsonObject(properties) ? { properties } : {}),
      ...(isJsonObject(metadata) ? { metadata } : {}),
      ...(label === undefined ? {} : { label }),
    };
  });

  const metadata = parseJson(input.metadataJson || '{}');
  if (!isJsonObject(metadata)) {
    throw new Error('CSV graph metadata must be a JSON object.');
  }
  return {
    snapshot: normalizeGraphSnapshotInput({
      metadata,
      nodes,
      edges,
      communities,
    }),
    metrics: Object.fromEntries(metrics),
  };
}

export function importCsv(input: CsvImportInput): GraphSnapshot {
  return importCsvWithMetrics(input).snapshot;
}
