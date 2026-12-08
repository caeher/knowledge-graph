import type {
  GraphStorageFieldRef,
  GraphStorageFieldScope,
} from '@caeher/knowledge-graph-contracts';
import type {
  JsonObject,
  JsonValue,
} from '@caeher/knowledge-graph-graph-model';

import {
  METADATA_FLAT_PREFIX,
  METADATA_JSON_KEY,
  PROPERTIES_JSON_KEY,
  PROPERTY_FLAT_PREFIX,
  PROVENANCE_JSON_KEY,
} from './labels.js';

export function encodeJson(value: unknown): string {
  return JSON.stringify(value);
}

export function flattenedFieldKey(
  scope: Exclude<GraphStorageFieldScope, 'content'>,
  path: string,
): string {
  const prefix =
    scope === 'properties' ? PROPERTY_FLAT_PREFIX : METADATA_FLAT_PREFIX;
  return `${prefix}${path}`;
}

export function flattenJsonObject(
  value: JsonObject,
  prefix: string,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  flattenInto(value, prefix, out);
  return out;
}

export function nodePropertyMap(
  workspace: string,
  node: {
    readonly id: string;
    readonly type: string;
    readonly label: string;
    readonly aliases: readonly string[];
    readonly content?: string | undefined;
    readonly weight: number;
    readonly properties: JsonObject;
    readonly metadata: JsonObject;
    readonly provenance: readonly unknown[];
    readonly createdAt: string;
    readonly updatedAt: string;
  },
): Record<string, unknown> {
  const props: Record<string, unknown> = {
    id: node.id,
    workspace,
    type: node.type,
    label: node.label,
    aliases: [...node.aliases],
    weight: node.weight,
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
    [PROPERTIES_JSON_KEY]: encodeJson(node.properties),
    [METADATA_JSON_KEY]: encodeJson(node.metadata),
    [PROVENANCE_JSON_KEY]: encodeJson(node.provenance),
    ...flattenJsonObject(node.properties, PROPERTY_FLAT_PREFIX),
    ...flattenJsonObject(node.metadata, METADATA_FLAT_PREFIX),
  };
  if (node.content !== undefined) {
    props['content'] = node.content;
  }
  return props;
}

export function edgePropertyMap(
  workspace: string,
  edge: {
    readonly id: string;
    readonly type: string;
    readonly directed: boolean;
    readonly weight: number;
    readonly confidence: number;
    readonly properties: JsonObject;
    readonly metadata: JsonObject;
    readonly provenance: readonly unknown[];
    readonly createdAt: string;
    readonly updatedAt: string;
  },
): Record<string, unknown> {
  return {
    id: edge.id,
    workspace,
    type: edge.type,
    directed: edge.directed,
    weight: edge.weight,
    confidence: edge.confidence,
    createdAt: edge.createdAt,
    updatedAt: edge.updatedAt,
    [PROPERTIES_JSON_KEY]: encodeJson(edge.properties),
    [METADATA_JSON_KEY]: encodeJson(edge.metadata),
    [PROVENANCE_JSON_KEY]: encodeJson(edge.provenance),
    ...flattenJsonObject(edge.properties, PROPERTY_FLAT_PREFIX),
    ...flattenJsonObject(edge.metadata, METADATA_FLAT_PREFIX),
  };
}

export function fieldKeyForFilter(field: GraphStorageFieldRef): string {
  switch (field.scope) {
    case 'properties':
      return flattenedFieldKey('properties', field.path);
    case 'metadata':
      return flattenedFieldKey('metadata', field.path);
    case 'content':
      return 'content';
    default: {
      const exhaustive: never = field.scope;
      return exhaustive;
    }
  }
}

function flattenInto(
  value: JsonObject,
  prefix: string,
  out: Record<string, unknown>,
): void {
  for (const [key, nested] of Object.entries(value)) {
    const path = `${prefix}${key}`;
    assignFlattenedValue(path, nested, out);
  }
}

function assignFlattenedValue(
  path: string,
  value: JsonValue,
  out: Record<string, unknown>,
): void {
  if (value === null) {
    return;
  }
  if (typeof value === 'object' && !Array.isArray(value)) {
    out[path] = encodeJson(value);
    flattenInto(value, `${path}.`, out);
    return;
  }
  if (Array.isArray(value)) {
    if (value.every((item) => isNeo4jScalar(item))) {
      out[path] = value;
      return;
    }
    out[path] = encodeJson(value);
    return;
  }
  out[path] = value;
}

function isNeo4jScalar(value: JsonValue): value is string | number | boolean {
  return (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}
