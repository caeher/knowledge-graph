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

import { parseCsv, rowsToObjects } from './csv.js';
import {
  DEFAULT_COMMUNITY_COLUMNS,
  DEFAULT_EDGE_COLUMNS,
  DEFAULT_NODE_COLUMNS,
  columnName,
  type CsvColumnMapping,
} from './options.js';

export interface CsvImportInput {
  readonly nodesCsv: string;
  readonly edgesCsv: string;
  readonly communitiesCsv?: string;
  readonly metadataJson?: string;
  readonly columns?: CsvColumnMapping;
}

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

function field(
  record: { readonly [column: string]: string },
  mapping: { readonly [field: string]: string } | undefined,
  name: string,
  fallback: string,
): string {
  const column = columnName(mapping, name, fallback);
  return record[column] ?? '';
}

export function importCsv(input: CsvImportInput): GraphSnapshot {
  const nodeMap = input.columns?.nodes;
  const edgeMap = input.columns?.edges;
  const communityMap = input.columns?.communities;
  const nodeRecords = rowsToObjects(parseCsv(input.nodesCsv));
  const edgeRecords = rowsToObjects(parseCsv(input.edgesCsv));
  const communityRecords =
    input.communitiesCsv === undefined
      ? []
      : rowsToObjects(parseCsv(input.communitiesCsv));

  const nodes: NodeInput[] = nodeRecords.map((record) => {
    const id = field(record, nodeMap, 'id', DEFAULT_NODE_COLUMNS.id);
    const content = field(
      record,
      nodeMap,
      'content',
      DEFAULT_NODE_COLUMNS.content,
    );
    const createdAt = field(
      record,
      nodeMap,
      'createdAt',
      DEFAULT_NODE_COLUMNS.createdAt,
    );
    const updatedAt = field(
      record,
      nodeMap,
      'updatedAt',
      DEFAULT_NODE_COLUMNS.updatedAt,
    );
    const base: NodeInput = {
      id,
      type:
        field(record, nodeMap, 'type', DEFAULT_NODE_COLUMNS.type) || 'entity',
      label: field(record, nodeMap, 'label', DEFAULT_NODE_COLUMNS.label) || id,
      aliases: asStringArray(
        parseJson(
          field(record, nodeMap, 'aliases', DEFAULT_NODE_COLUMNS.aliases),
          [],
        ),
      ),
      weight: Number(
        field(record, nodeMap, 'weight', DEFAULT_NODE_COLUMNS.weight) || '1',
      ),
      properties: asObject(
        parseJson(
          field(record, nodeMap, 'properties', DEFAULT_NODE_COLUMNS.properties),
          {},
        ),
      ),
      metadata: asObject(
        parseJson(
          field(record, nodeMap, 'metadata', DEFAULT_NODE_COLUMNS.metadata),
          {},
        ),
      ),
      provenance: asProvenance(
        parseJson(
          field(record, nodeMap, 'provenance', DEFAULT_NODE_COLUMNS.provenance),
          [],
        ),
      ),
    };
    const withContent = content.length > 0 ? { ...base, content } : base;
    if (createdAt.length > 0 && updatedAt.length > 0) {
      return { ...withContent, createdAt, updatedAt };
    }
    if (createdAt.length > 0) {
      return { ...withContent, createdAt };
    }
    if (updatedAt.length > 0) {
      return { ...withContent, updatedAt };
    }
    return withContent;
  });

  const edges: EdgeInput[] = edgeRecords.map((record) => {
    const createdAt = field(
      record,
      edgeMap,
      'createdAt',
      DEFAULT_EDGE_COLUMNS.createdAt,
    );
    const updatedAt = field(
      record,
      edgeMap,
      'updatedAt',
      DEFAULT_EDGE_COLUMNS.updatedAt,
    );
    const base: EdgeInput = {
      id: field(record, edgeMap, 'id', DEFAULT_EDGE_COLUMNS.id),
      source: field(record, edgeMap, 'source', DEFAULT_EDGE_COLUMNS.source),
      target: field(record, edgeMap, 'target', DEFAULT_EDGE_COLUMNS.target),
      type:
        field(record, edgeMap, 'type', DEFAULT_EDGE_COLUMNS.type) ||
        'RELATED_TO',
      directed:
        field(record, edgeMap, 'directed', DEFAULT_EDGE_COLUMNS.directed) !==
        'false',
      weight: Number(
        field(record, edgeMap, 'weight', DEFAULT_EDGE_COLUMNS.weight) || '1',
      ),
      confidence: Number(
        field(record, edgeMap, 'confidence', DEFAULT_EDGE_COLUMNS.confidence) ||
          '1',
      ),
      properties: asObject(
        parseJson(
          field(record, edgeMap, 'properties', DEFAULT_EDGE_COLUMNS.properties),
          {},
        ),
      ),
      metadata: asObject(
        parseJson(
          field(record, edgeMap, 'metadata', DEFAULT_EDGE_COLUMNS.metadata),
          {},
        ),
      ),
      provenance: asProvenance(
        parseJson(
          field(record, edgeMap, 'provenance', DEFAULT_EDGE_COLUMNS.provenance),
          [],
        ),
      ),
    };
    if (createdAt.length > 0 && updatedAt.length > 0) {
      return { ...base, createdAt, updatedAt };
    }
    if (createdAt.length > 0) {
      return { ...base, createdAt };
    }
    if (updatedAt.length > 0) {
      return { ...base, updatedAt };
    }
    return base;
  });

  const communities: CommunityInput[] = communityRecords.map((record) => {
    const label = field(
      record,
      communityMap,
      'label',
      DEFAULT_COMMUNITY_COLUMNS.label,
    );
    const base: CommunityInput = {
      id: field(record, communityMap, 'id', DEFAULT_COMMUNITY_COLUMNS.id),
      memberNodeIds: asStringArray(
        parseJson(
          field(
            record,
            communityMap,
            'memberNodeIds',
            DEFAULT_COMMUNITY_COLUMNS.memberNodeIds,
          ),
          [],
        ),
      ),
      properties: asObject(
        parseJson(
          field(
            record,
            communityMap,
            'properties',
            DEFAULT_COMMUNITY_COLUMNS.properties,
          ),
          {},
        ),
      ),
      metadata: asObject(
        parseJson(
          field(
            record,
            communityMap,
            'metadata',
            DEFAULT_COMMUNITY_COLUMNS.metadata,
          ),
          {},
        ),
      ),
    };
    if (label.length === 0) {
      return base;
    }
    return { ...base, label };
  });

  let metadata: GraphMetadataInput = {};
  if (input.metadataJson !== undefined && input.metadataJson.length > 0) {
    metadata = asObject(parseJson(input.metadataJson, {}));
  }

  return normalizeGraphSnapshotInput({
    metadata,
    nodes,
    edges,
    communities,
  });
}
