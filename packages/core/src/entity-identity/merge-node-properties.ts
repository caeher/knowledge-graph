import type {
  JsonObject,
  JsonValue,
} from '@caeher/knowledge-graph-graph-model';
import type { GraphNode } from '@caeher/knowledge-graph-graph-model';

import type {
  EntityPropertyMergePolicy,
  EntityPropertyMergeResolverContext,
  EntityPropertyMergeStrategy,
} from './entity-identity-types.js';

function isStrategy(
  policy: EntityPropertyMergePolicy,
): policy is EntityPropertyMergeStrategy {
  return typeof policy === 'string';
}

function combineUniqueArrays(canonical: unknown, incoming: unknown): unknown {
  const values = new Set<unknown>();
  for (const entry of [canonical, incoming]) {
    if (Array.isArray(entry)) {
      for (const item of entry) {
        values.add(item);
      }
    } else if (entry !== undefined && entry !== null) {
      values.add(entry);
    }
  }
  return [...values];
}

function preferNonEmpty(canonical: unknown, incoming: unknown): unknown {
  if (
    incoming !== undefined &&
    incoming !== null &&
    !(
      typeof incoming === 'string' &&
      incoming.length === 0 &&
      typeof canonical === 'string' &&
      canonical.length > 0
    )
  ) {
    if (typeof incoming === 'string' && incoming.length > 0) {
      return incoming;
    }
    if (typeof incoming !== 'string') {
      return incoming;
    }
  }
  return canonical;
}

function applyStrategy(
  strategy: EntityPropertyMergeStrategy,
  canonical: unknown,
  incoming: unknown,
): unknown {
  switch (strategy) {
    case 'keep-canonical':
      return canonical;
    case 'overwrite-with-incoming':
      return incoming;
    case 'combine-unique-arrays':
      return combineUniqueArrays(canonical, incoming);
    case 'prefer-non-empty':
      return preferNonEmpty(canonical, incoming);
    default: {
      const _exhaustive: never = strategy;
      return _exhaustive;
    }
  }
}

function resolvePropertyValue(
  policy: EntityPropertyMergePolicy,
  context: EntityPropertyMergeResolverContext,
): unknown {
  if (isStrategy(policy)) {
    return applyStrategy(policy, context.canonical, context.incoming);
  }
  return policy(context);
}

export interface MergeEntityNodesOptions {
  readonly canonicalId: string;
  readonly nodes: readonly GraphNode[];
  readonly defaultProperties?: EntityPropertyMergePolicy | undefined;
  readonly propertyKeys?:
    Readonly<Record<string, EntityPropertyMergePolicy>> | undefined;
}

export function mergeEntityNodes(options: MergeEntityNodesOptions): GraphNode {
  const canonical =
    options.nodes.find((node) => node.id === options.canonicalId) ??
    options.nodes[0]!;
  const others = options.nodes.filter((node) => node.id !== canonical.id);
  const defaultPolicy: EntityPropertyMergePolicy =
    options.defaultProperties ?? 'keep-canonical';

  const aliases = new Set<string>(canonical.aliases);
  for (const node of others) {
    aliases.add(node.label);
    for (const alias of node.aliases) {
      aliases.add(alias);
    }
  }

  const provenance = [...canonical.provenance];
  const provenanceKeys = new Set(
    provenance.map((item) => JSON.stringify(item)),
  );
  for (const node of others) {
    for (const item of node.provenance) {
      const key = JSON.stringify(item);
      if (!provenanceKeys.has(key)) {
        provenanceKeys.add(key);
        provenance.push(item);
      }
    }
  }

  const properties: Record<string, JsonValue> = { ...canonical.properties };
  const keys = new Set<string>([
    ...Object.keys(properties),
    ...others.flatMap((node) => Object.keys(node.properties)),
  ]);
  for (const key of keys) {
    let value: unknown = properties[key];
    for (const node of others) {
      const policy = options.propertyKeys?.[key] ?? defaultPolicy;
      value = resolvePropertyValue(policy, {
        key,
        canonical: value,
        incoming: node.properties[key],
        sourceNodeId: node.id,
      });
    }
    if (value !== undefined) {
      properties[key] = value as JsonValue;
    }
  }

  const weight = options.nodes.reduce(
    (max, node) => Math.max(max, node.weight),
    canonical.weight,
  );

  const merged: GraphNode = {
    ...canonical,
    aliases: [...aliases],
    provenance,
    properties: properties as JsonObject,
    weight,
    updatedAt: new Date().toISOString(),
  };

  if (merged.content === undefined) {
    const longest = options.nodes
      .map((node) => node.content)
      .filter((content): content is string => content !== undefined)
      .sort((left, right) => right.length - left.length)[0];
    if (longest !== undefined) {
      return { ...merged, content: longest };
    }
  }

  return merged;
}
