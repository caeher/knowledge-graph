/** Tipos de nodo incluidos en el registro por defecto (minúsculas). */
export const PREDEFINED_NODE_TYPES = [
  'document',
  'section',
  'paragraph',
  'chunk',
  'word',
  'keyword',
  'concept',
  'entity',
  'person',
  'organization',
  'location',
  'technology',
  'topic',
  'tag',
  'file',
  'class',
  'function',
  'method',
  'interface',
  'module',
  'custom',
] as const;

export type PredefinedNodeType = (typeof PREDEFINED_NODE_TYPES)[number];

/** Tipos de relación incluidos en el registro por defecto (`UPPER_SNAKE_CASE`). */
export const PREDEFINED_EDGE_TYPES = [
  'REFERENCES',
  'MENTIONS',
  'CONTAINS',
  'BELONGS_TO',
  'RELATED_TO',
  'SIMILAR_TO',
  'CO_OCCURS_WITH',
  'DEPENDS_ON',
  'IMPORTS',
  'EXTENDS',
  'IMPLEMENTS',
  'CALLS',
  'DEFINES',
  'USES',
  'PART_OF',
  'IS_A',
  'AUTHORED_BY',
  'CUSTOM',
] as const;

export type PredefinedEdgeType = (typeof PREDEFINED_EDGE_TYPES)[number];

const NODE_TYPE_PATTERN = /^[a-z][a-z0-9_]*$/;
const EDGE_TYPE_PATTERN = /^[A-Z][A-Z0-9_]*$/;

export function isCanonicalNodeTypeName(type: string): boolean {
  return NODE_TYPE_PATTERN.test(type);
}

export function isCanonicalEdgeTypeName(type: string): boolean {
  return EDGE_TYPE_PATTERN.test(type);
}

export function assertCanonicalNodeTypeName(type: string): void {
  if (!isCanonicalNodeTypeName(type)) {
    throw new Error(
      `Node type "${type}" must use lowercase naming (e.g. "document", "custom").`,
    );
  }
}

export function assertCanonicalEdgeTypeName(type: string): void {
  if (!isCanonicalEdgeTypeName(type)) {
    throw new Error(
      `Edge type "${type}" must use UPPER_SNAKE_CASE naming (e.g. "REFERENCES", "CUSTOM").`,
    );
  }
}
