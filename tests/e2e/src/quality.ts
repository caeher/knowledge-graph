import type {
  GraphEdge,
  GraphNode,
  GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';

import {
  ENTITY_NODE_TYPES,
  FORBIDDEN_RELATIONSHIPS,
  GOLD_ENTITIES,
  GOLD_RELATIONSHIPS,
  MERGE_SURFACES,
  QUALITY_THRESHOLD,
  SCORED_RELATIONSHIP_TYPES,
  type GoldEntity,
  type GoldRelationship,
} from './gold.js';

const ENTITY_TYPE_SET = new Set<string>(ENTITY_NODE_TYPES);
const SCORED_TYPE_SET = new Set<string>(SCORED_RELATIONSHIP_TYPES);

export interface QualityCounts {
  readonly expected: number;
  readonly predicted: number;
  readonly hits: number;
  readonly precision: number;
  readonly coverage: number;
}

export interface ExtractionQualityReport {
  readonly entities: QualityCounts;
  readonly relationships: QualityCounts;
  readonly missingEntities: readonly GoldEntity[];
  readonly extraEntities: readonly GoldEntity[];
  readonly duplicateEntities: readonly GoldEntity[];
  readonly missingRelationships: readonly GoldRelationship[];
  readonly extraRelationships: readonly GoldRelationship[];
  readonly invalidRelationships: readonly GoldRelationship[];
  readonly unmergedSurfaces: readonly {
    readonly type: string;
    readonly labels: readonly string[];
    readonly nodeCount: number;
  }[];
  readonly passed: boolean;
}

function entityKey(entity: GoldEntity): string {
  return `${entity.type}\t${entity.label}`;
}

function relationshipKey(relationship: GoldRelationship): string {
  return [
    relationship.sourceType,
    relationship.sourceLabel,
    relationship.type,
    relationship.targetType,
    relationship.targetLabel,
  ].join('\t');
}

function ratio(numerator: number, denominator: number): number {
  return denominator === 0 ? 1 : numerator / denominator;
}

function counts(
  expected: number,
  predicted: number,
  hits: number,
): QualityCounts {
  return {
    expected,
    predicted,
    hits,
    precision: ratio(hits, predicted),
    coverage: ratio(hits, expected),
  };
}

function isEntityNode(node: GraphNode): boolean {
  return ENTITY_TYPE_SET.has(node.type);
}

function nodeSurfaces(node: GraphNode): readonly string[] {
  return [...new Set([node.label, ...node.aliases])];
}

function scoredRelationships(
  snapshot: GraphSnapshot,
): readonly GoldRelationship[] {
  const byId = new Map(snapshot.nodes.map((node) => [node.id, node]));
  const scored: GoldRelationship[] = [];
  for (const edge of snapshot.edges) {
    if (!SCORED_TYPE_SET.has(edge.type)) {
      continue;
    }
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    if (source === undefined || target === undefined) {
      continue;
    }
    if (edge.type === 'MENTIONS' && !isEntityNode(target)) {
      continue;
    }
    scored.push({
      sourceType: source.type,
      sourceLabel: source.label,
      type: edge.type,
      targetType: target.type,
      targetLabel: target.label,
    });
  }
  return scored;
}

function uniqueByKey<T>(items: readonly T[], keyOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const item of items) {
    const key = keyOf(item);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(item);
  }
  return unique;
}

function findDuplicates(nodes: readonly GraphNode[]): GoldEntity[] {
  const grouped = new Map<string, GraphNode[]>();
  for (const node of nodes.filter(isEntityNode)) {
    const key = entityKey({ type: node.type, label: node.label });
    const group = grouped.get(key) ?? [];
    group.push(node);
    grouped.set(key, group);
  }
  return [...grouped.entries()]
    .filter(([, group]) => group.length > 1)
    .map(([key]) => {
      const [type, label] = key.split('\t');
      return { type: type ?? '', label: label ?? '' };
    });
}

function findUnmergedSurfaces(nodes: readonly GraphNode[]) {
  return MERGE_SURFACES.flatMap((entry) => {
    const matching = nodes.filter(
      (node) =>
        node.type === entry.type &&
        entry.labels.some((label) => nodeSurfaces(node).includes(label)),
    );
    return matching.length > 1
      ? [{ type: entry.type, labels: entry.labels, nodeCount: matching.length }]
      : [];
  });
}

function allTypedRelationships(
  snapshot: GraphSnapshot,
): readonly GoldRelationship[] {
  const byId = new Map(snapshot.nodes.map((node) => [node.id, node]));
  const typed: GoldRelationship[] = [];
  for (const edge of snapshot.edges) {
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    if (source === undefined || target === undefined) {
      continue;
    }
    typed.push({
      sourceType: source.type,
      sourceLabel: source.label,
      type: edge.type,
      targetType: target.type,
      targetLabel: target.label,
    });
  }
  return typed;
}

function findForbidden(
  actual: readonly GoldRelationship[],
): GoldRelationship[] {
  const keys = new Set(actual.map(relationshipKey));
  return FORBIDDEN_RELATIONSHIPS.filter((item) =>
    keys.has(relationshipKey(item)),
  );
}

export function measureExtractionQuality(
  snapshot: GraphSnapshot,
): ExtractionQualityReport {
  const actualEntities = uniqueByKey(
    snapshot.nodes.filter(isEntityNode).map((node) => ({
      type: node.type,
      label: node.label,
    })),
    entityKey,
  );
  const actualRelationships = uniqueByKey(
    scoredRelationships(snapshot),
    relationshipKey,
  );

  const expectedEntityKeys = new Set(GOLD_ENTITIES.map(entityKey));
  const actualEntityKeys = new Set(actualEntities.map(entityKey));
  const expectedRelationshipKeys = new Set(
    GOLD_RELATIONSHIPS.map(relationshipKey),
  );
  const actualRelationshipKeys = new Set(
    actualRelationships.map(relationshipKey),
  );

  const missingEntities = GOLD_ENTITIES.filter(
    (entity) => !actualEntityKeys.has(entityKey(entity)),
  );
  const extraEntities = actualEntities.filter(
    (entity) => !expectedEntityKeys.has(entityKey(entity)),
  );
  const missingRelationships = GOLD_RELATIONSHIPS.filter(
    (relationship) =>
      !actualRelationshipKeys.has(relationshipKey(relationship)),
  );
  const extraRelationships = actualRelationships.filter(
    (relationship) =>
      !expectedRelationshipKeys.has(relationshipKey(relationship)),
  );
  const duplicateEntities = findDuplicates(snapshot.nodes);
  const unmergedSurfaces = findUnmergedSurfaces(snapshot.nodes);
  const invalidRelationships = findForbidden(allTypedRelationships(snapshot));

  const entityHits = GOLD_ENTITIES.length - missingEntities.length;
  const relationshipHits =
    GOLD_RELATIONSHIPS.length - missingRelationships.length;
  const entities = counts(
    GOLD_ENTITIES.length,
    actualEntities.length,
    entityHits,
  );
  const relationships = counts(
    GOLD_RELATIONSHIPS.length,
    actualRelationships.length,
    relationshipHits,
  );

  const passed =
    entities.precision >= QUALITY_THRESHOLD.precision &&
    entities.coverage >= QUALITY_THRESHOLD.coverage &&
    relationships.precision >= QUALITY_THRESHOLD.precision &&
    relationships.coverage >= QUALITY_THRESHOLD.coverage &&
    duplicateEntities.length === 0 &&
    unmergedSurfaces.length === 0 &&
    invalidRelationships.length === 0;

  return {
    entities,
    relationships,
    missingEntities,
    extraEntities,
    duplicateEntities,
    missingRelationships,
    extraRelationships,
    invalidRelationships,
    unmergedSurfaces,
    passed,
  };
}

function formatEntity(entity: GoldEntity): string {
  return `${entity.type}:${entity.label}`;
}

function formatRelationship(relationship: GoldRelationship): string {
  return `${relationship.sourceType}:${relationship.sourceLabel} -[${relationship.type}]-> ${relationship.targetType}:${relationship.targetLabel}`;
}

function formatList(
  title: string,
  items: readonly string[],
): string | undefined {
  if (items.length === 0) {
    return undefined;
  }
  return `${title}:\n${items.map((item) => `  - ${item}`).join('\n')}`;
}

/** Texto para CI cuando la calidad cae por debajo del umbral. */
export function formatQualityDiff(report: ExtractionQualityReport): string {
  const lines = [
    `entities precision=${String(report.entities.precision)} coverage=${String(report.entities.coverage)} ` +
      `(hits ${String(report.entities.hits)}/${String(report.entities.expected)}, predicted ${String(report.entities.predicted)})`,
    `relationships precision=${String(report.relationships.precision)} coverage=${String(report.relationships.coverage)} ` +
      `(hits ${String(report.relationships.hits)}/${String(report.relationships.expected)}, predicted ${String(report.relationships.predicted)})`,
    formatList('missing entities', report.missingEntities.map(formatEntity)),
    formatList('extra entities', report.extraEntities.map(formatEntity)),
    formatList(
      'duplicate entities',
      report.duplicateEntities.map(formatEntity),
    ),
    formatList(
      'unmerged surfaces',
      report.unmergedSurfaces.map(
        (entry) =>
          `${entry.type}:{${entry.labels.join(', ')}} -> ${String(entry.nodeCount)} nodes`,
      ),
    ),
    formatList(
      'missing relationships',
      report.missingRelationships.map(formatRelationship),
    ),
    formatList(
      'extra relationships',
      report.extraRelationships.map(formatRelationship),
    ),
    formatList(
      'invalid relationships',
      report.invalidRelationships.map(formatRelationship),
    ),
  ].filter((line): line is string => line !== undefined);
  return lines.join('\n');
}

export function withExtraEntity(
  snapshot: GraphSnapshot,
  entity: GoldEntity,
): GraphSnapshot {
  const extra: GraphNode = {
    id: `extra-${entity.type}-${entity.label}`,
    type: entity.type,
    label: entity.label,
    aliases: [],
    weight: 1,
    properties: {},
    metadata: {},
    provenance: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  return { ...snapshot, nodes: [...snapshot.nodes, extra] };
}

export function withExtraRelationship(
  snapshot: GraphSnapshot,
  relationship: GoldRelationship,
  endpoints: {
    readonly sourceId: string;
    readonly targetId: string;
  },
): GraphSnapshot {
  const extra: GraphEdge = {
    id: `extra-${relationship.type}`,
    source: endpoints.sourceId,
    target: endpoints.targetId,
    type: relationship.type,
    directed: true,
    weight: 1,
    confidence: 1,
    properties: {},
    metadata: {},
    provenance: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  return { ...snapshot, edges: [...snapshot.edges, extra] };
}
