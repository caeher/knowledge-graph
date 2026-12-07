import type { JsonObject } from './json.js';
import {
  type PredefinedEdgeType,
  type PredefinedNodeType,
  PREDEFINED_EDGE_TYPES,
  PREDEFINED_NODE_TYPES,
  assertCanonicalEdgeTypeName,
  assertCanonicalNodeTypeName,
} from './predefined-types.js';
import {
  type EdgeTypeDefinition,
  type NodeTypeDefinition,
  edgeTypeDefinitionsEqual,
  nodeTypeDefinitionsEqual,
} from './type-definition.js';
import { GraphTypeRegistryError } from './type-registry-errors.js';

export interface GraphTypeRegistryOptions {
  /**
   * Si es `true`, solo se aceptan tipos presentes en el registro.
   * Por defecto es `false` (modo abierto).
   */
  readonly strict?: boolean;
}

export interface GraphTypeRegistry<
  TNodeType extends string = PredefinedNodeType,
  TEdgeType extends string = PredefinedEdgeType,
> {
  readonly strict: boolean;

  registerNodeType<const T extends string>(
    definition: NodeTypeDefinition & { readonly type: T },
  ): GraphTypeRegistry<TNodeType | T, TEdgeType>;

  registerEdgeType<const T extends string>(
    definition: EdgeTypeDefinition & { readonly type: T },
  ): GraphTypeRegistry<TNodeType, TEdgeType | T>;

  getNodeTypeDefinition(type: string): NodeTypeDefinition | undefined;
  getEdgeTypeDefinition(type: string): EdgeTypeDefinition | undefined;

  resolveEdgeDirected(
    type: string,
    directed: boolean | undefined,
  ): boolean | undefined;

  assertValidNode(node: {
    readonly type: string;
    readonly properties?: JsonObject;
  }): void;

  assertValidEdge(
    edge: {
      readonly type: string;
      readonly source: string;
      readonly target: string;
      readonly properties?: JsonObject;
    },
    context: EdgeValidationContext,
  ): void;
}

export interface EdgeValidationContext {
  resolveNodeType(nodeId: string): string | undefined;
}

interface GraphTypeRegistryState {
  readonly strict: boolean;
  readonly nodeDefinitions: ReadonlyMap<string, NodeTypeDefinition>;
  readonly edgeDefinitions: ReadonlyMap<string, EdgeTypeDefinition>;
}

function createPredefinedNodeDefinitions(): ReadonlyMap<
  string,
  NodeTypeDefinition
> {
  const map = new Map<string, NodeTypeDefinition>();
  for (const type of PREDEFINED_NODE_TYPES) {
    map.set(type, { type });
  }
  return map;
}

function createPredefinedEdgeDefinitions(): ReadonlyMap<
  string,
  EdgeTypeDefinition
> {
  const map = new Map<string, EdgeTypeDefinition>();
  for (const type of PREDEFINED_EDGE_TYPES) {
    map.set(type, { type });
  }
  return map;
}

class GraphTypeRegistryImpl<
  TNodeType extends string,
  TEdgeType extends string,
> implements GraphTypeRegistry<TNodeType, TEdgeType> {
  readonly strict: boolean;
  private readonly state: GraphTypeRegistryState;

  constructor(state: GraphTypeRegistryState) {
    this.strict = state.strict;
    this.state = state;
  }

  registerNodeType<const T extends string>(
    definition: NodeTypeDefinition & { readonly type: T },
  ): GraphTypeRegistry<TNodeType | T, TEdgeType> {
    assertCanonicalNodeTypeName(definition.type);
    const current = this.state.nodeDefinitions.get(definition.type);
    if (
      current !== undefined &&
      nodeTypeDefinitionsEqual(current, definition)
    ) {
      return this;
    }
    const nextNodes = registerNodeDefinition(
      this.state.nodeDefinitions,
      definition,
      'node',
    );
    return new GraphTypeRegistryImpl<TNodeType | T, TEdgeType>({
      ...this.state,
      nodeDefinitions: nextNodes,
    });
  }

  registerEdgeType<const T extends string>(
    definition: EdgeTypeDefinition & { readonly type: T },
  ): GraphTypeRegistry<TNodeType, TEdgeType | T> {
    assertCanonicalEdgeTypeName(definition.type);
    const current = this.state.edgeDefinitions.get(definition.type);
    if (
      current !== undefined &&
      edgeTypeDefinitionsEqual(current, definition)
    ) {
      return this;
    }
    const nextEdges = registerEdgeDefinition(
      this.state.edgeDefinitions,
      definition,
    );
    return new GraphTypeRegistryImpl<TNodeType, TEdgeType | T>({
      ...this.state,
      edgeDefinitions: nextEdges,
    });
  }

  getNodeTypeDefinition(type: string): NodeTypeDefinition | undefined {
    return this.state.nodeDefinitions.get(type);
  }

  getEdgeTypeDefinition(type: string): EdgeTypeDefinition | undefined {
    return this.state.edgeDefinitions.get(type);
  }

  resolveEdgeDirected(
    type: string,
    directed: boolean | undefined,
  ): boolean | undefined {
    if (directed !== undefined) {
      return directed;
    }
    return this.state.edgeDefinitions.get(type)?.directed;
  }

  assertValidNode(node: {
    readonly type: string;
    readonly properties?: JsonObject;
  }): void {
    const definition = this.state.nodeDefinitions.get(node.type);
    if (definition === undefined) {
      if (this.strict) {
        throw new GraphTypeRegistryError(
          'unregistered_node_type',
          `Node type "${node.type}" is not registered and the registry is in strict mode.`,
        );
      }
      return;
    }
    runPropertiesValidator(definition.validateProperties, node.properties, {
      kind: 'node',
      type: node.type,
    });
  }

  assertValidEdge(
    edge: {
      readonly type: string;
      readonly source: string;
      readonly target: string;
      readonly properties?: JsonObject;
    },
    context: EdgeValidationContext,
  ): void {
    const definition = this.state.edgeDefinitions.get(edge.type);
    if (definition === undefined) {
      if (this.strict) {
        throw new GraphTypeRegistryError(
          'unregistered_edge_type',
          `Edge type "${edge.type}" is not registered and the registry is in strict mode.`,
        );
      }
      return;
    }

    assertEdgeEndpointsAllowed(edge, definition, context);
    runPropertiesValidator(definition.validateProperties, edge.properties, {
      kind: 'edge',
      type: edge.type,
    });
  }
}

function registerNodeDefinition(
  existing: ReadonlyMap<string, NodeTypeDefinition>,
  definition: NodeTypeDefinition,
  kind: 'node',
): ReadonlyMap<string, NodeTypeDefinition> {
  const current = existing.get(definition.type);
  if (current !== undefined) {
    throw new GraphTypeRegistryError(
      'duplicate_type_registration',
      `A ${kind} type named "${definition.type}" is already registered with a different definition.`,
    );
  }
  const next = new Map(existing);
  next.set(definition.type, definition);
  return next;
}

function registerEdgeDefinition(
  existing: ReadonlyMap<string, EdgeTypeDefinition>,
  definition: EdgeTypeDefinition,
): ReadonlyMap<string, EdgeTypeDefinition> {
  const current = existing.get(definition.type);
  if (current !== undefined) {
    throw new GraphTypeRegistryError(
      'duplicate_type_registration',
      `An edge type named "${definition.type}" is already registered with a different definition.`,
    );
  }
  const next = new Map(existing);
  next.set(definition.type, definition);
  return next;
}

function assertEdgeEndpointsAllowed(
  edge: { readonly source: string; readonly target: string },
  definition: EdgeTypeDefinition,
  context: EdgeValidationContext,
): void {
  const sourceType = context.resolveNodeType(edge.source);
  const targetType = context.resolveNodeType(edge.target);

  if (
    definition.allowedSourceTypes !== undefined &&
    definition.allowedSourceTypes.length > 0
  ) {
    if (sourceType === undefined) {
      throw new GraphTypeRegistryError(
        'edge_endpoint_unknown',
        `Cannot validate source of edge from "${edge.source}": node type is unknown.`,
      );
    }
    if (!definition.allowedSourceTypes.includes(sourceType)) {
      throw new GraphTypeRegistryError(
        'edge_source_type_not_allowed',
        `Edge type "${definition.type}" does not allow source node type "${sourceType}"; allowed: ${formatTypeList(definition.allowedSourceTypes)}.`,
      );
    }
  }

  if (
    definition.allowedTargetTypes !== undefined &&
    definition.allowedTargetTypes.length > 0
  ) {
    if (targetType === undefined) {
      throw new GraphTypeRegistryError(
        'edge_endpoint_unknown',
        `Cannot validate target of edge to "${edge.target}": node type is unknown.`,
      );
    }
    if (!definition.allowedTargetTypes.includes(targetType)) {
      throw new GraphTypeRegistryError(
        'edge_target_type_not_allowed',
        `Edge type "${definition.type}" does not allow target node type "${targetType}"; allowed: ${formatTypeList(definition.allowedTargetTypes)}.`,
      );
    }
  }
}

function formatTypeList(types: readonly string[]): string {
  return types.map((value) => `"${value}"`).join(', ');
}

function runPropertiesValidator(
  validator: ((properties: JsonObject) => void) | undefined,
  properties: JsonObject | undefined,
  context: { readonly kind: 'node' | 'edge'; readonly type: string },
): void {
  if (validator === undefined) {
    return;
  }
  try {
    validator(properties ?? {});
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : `Invalid properties for ${context.kind} type "${context.type}".`;
    throw new GraphTypeRegistryError('invalid_properties', message, {
      cause: error,
    });
  }
}

export function createGraphTypeRegistry<
  TNodeType extends string = PredefinedNodeType,
  TEdgeType extends string = PredefinedEdgeType,
>(
  options: GraphTypeRegistryOptions = {},
): GraphTypeRegistry<TNodeType, TEdgeType> {
  const strict = options.strict ?? false;
  return new GraphTypeRegistryImpl<TNodeType, TEdgeType>({
    strict,
    nodeDefinitions: createPredefinedNodeDefinitions(),
    edgeDefinitions: createPredefinedEdgeDefinitions(),
  });
}

export type InferRegistryNodeTypes<R> =
  R extends GraphTypeRegistry<infer TNodeType, string> ? TNodeType : never;

export type InferRegistryEdgeTypes<R> =
  R extends GraphTypeRegistry<string, infer TEdgeType> ? TEdgeType : never;
