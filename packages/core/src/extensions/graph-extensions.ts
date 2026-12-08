import { KnowledgeGraphConfigurationError } from '@caeher/knowledge-graph-contracts';
import type {
  EdgeInput,
  EdgeTypeDefinition,
  GraphTypeRegistry,
  NodeInput,
  NodeTypeDefinition,
} from '@caeher/knowledge-graph-graph-model';
import type { AnyStageDefinition } from '@caeher/knowledge-graph-pipeline';

/** Retira lo registrado. Llamarla más de una vez no tiene efecto. */
export type RemoveExtension = () => void;

/**
 * Regla propia sobre lo que se escribe en el grafo. Lanza un error para rechazarlo. Se
 * aplica a las escrituras manuales, a `build()` y a `import()`.
 */
export interface GraphValidator {
  readonly name: string;
  readonly validateNode?: ((node: NodeInput) => void) | undefined;
  readonly validateEdge?: ((edge: Omit<EdgeInput, 'id'>) => void) | undefined;
}

/**
 * Puntos de extensión de una instancia ya creada. Los comparten todos sus espacios de
 * trabajo. Cada registro devuelve la función que lo retira.
 */
export interface GraphExtensions {
  registerNodeType(definition: NodeTypeDefinition): RemoveExtension;
  registerEdgeType(definition: EdgeTypeDefinition): RemoveExtension;
  registerValidator(validator: GraphValidator): RemoveExtension;
  /**
   * Añade una etapa a `build()`. Recibe los datos del documento y las salidas de sus
   * dependencias. Si devuelve `nodes` o `mentions`, se guardan en el grafo con el resto,
   * salvo que la etapa dependa de `persist`.
   */
  registerStage(stage: AnyStageDefinition): RemoveExtension;
}

export interface GraphExtensionState {
  readonly extensions: GraphExtensions;
  /** Tipos de la configuración y de las extensiones, con los validadores aplicados. */
  readonly types: GraphTypeRegistry;
  readonly stages: readonly AnyStageDefinition[];
  readonly validate: (
    nodes: readonly NodeInput[],
    edges: readonly EdgeInput[],
  ) => void;
}

/** Etapas de `build()`, presentes o no según los providers registrados. */
const BUILTIN_STAGE_IDS: ReadonlySet<string> = new Set([
  'parse',
  'chunk',
  'keywords',
  'entities',
  'relationships',
  'corpus-relationships',
  'vector-index',
  'persist',
]);

function add<T>(
  entries: Map<string, T>,
  what: string,
  name: string,
  value: T,
): RemoveExtension {
  if (entries.has(name)) {
    throw new KnowledgeGraphConfigurationError(
      `${what} "${name}" is already registered.`,
      { context: { name } },
    );
  }
  entries.set(name, value);
  return () => {
    if (entries.get(name) === value) {
      entries.delete(name);
    }
  };
}

export function createGraphExtensionState(
  base: GraphTypeRegistry,
): GraphExtensionState {
  const nodeTypes = new Map<string, NodeTypeDefinition>();
  const edgeTypes = new Map<string, EdgeTypeDefinition>();
  const validators = new Map<string, GraphValidator>();
  const stages = new Map<string, AnyStageDefinition>();
  let types: GraphTypeRegistry | undefined;

  // El registro de tipos es inmutable: se vuelve a componer tras cada cambio.
  const composeTypes = (): GraphTypeRegistry => {
    let registry: GraphTypeRegistry = base;
    for (const definition of nodeTypes.values()) {
      registry = registry.registerNodeType(definition) as GraphTypeRegistry;
    }
    for (const definition of edgeTypes.values()) {
      registry = registry.registerEdgeType(definition) as GraphTypeRegistry;
    }
    const composed = registry;
    return {
      strict: composed.strict,
      registerNodeType: (definition) => composed.registerNodeType(definition),
      registerEdgeType: (definition) => composed.registerEdgeType(definition),
      getNodeTypeDefinition: (type) => composed.getNodeTypeDefinition(type),
      getEdgeTypeDefinition: (type) => composed.getEdgeTypeDefinition(type),
      resolveEdgeDirected: (type, directed) =>
        composed.resolveEdgeDirected(type, directed),
      assertValidNode(node) {
        composed.assertValidNode(node);
        for (const validator of validators.values()) {
          validator.validateNode?.(node as NodeInput);
        }
      },
      assertValidEdge(edge, context) {
        composed.assertValidEdge(edge, context);
        for (const validator of validators.values()) {
          validator.validateEdge?.(edge);
        }
      },
    };
  };

  const registerType = <T extends { readonly type: string }>(
    entries: Map<string, T>,
    what: string,
    existing: T | undefined,
    definition: T,
  ): RemoveExtension => {
    if (existing !== undefined) {
      throw new KnowledgeGraphConfigurationError(
        `${what} "${definition.type}" is already registered.`,
        { context: { name: definition.type } },
      );
    }
    const remove = add(entries, what, definition.type, definition);
    try {
      // Comprueba también el formato del nombre.
      types = composeTypes();
    } catch (error) {
      remove();
      throw error;
    }
    return () => {
      remove();
      types = undefined;
    };
  };

  const currentTypes = (): GraphTypeRegistry => (types ??= composeTypes());

  return {
    get types() {
      return currentTypes();
    },
    get stages() {
      return [...stages.values()];
    },
    validate(nodes, edges) {
      for (const { validateNode, validateEdge } of validators.values()) {
        if (validateNode !== undefined) {
          for (const node of nodes) {
            validateNode(node);
          }
        }
        if (validateEdge !== undefined) {
          for (const edge of edges) {
            validateEdge(edge);
          }
        }
      }
    },
    extensions: {
      registerNodeType: (definition) =>
        registerType(
          nodeTypes,
          'Node type',
          currentTypes().getNodeTypeDefinition(definition.type),
          definition,
        ),
      registerEdgeType: (definition) =>
        registerType(
          edgeTypes,
          'Edge type',
          currentTypes().getEdgeTypeDefinition(definition.type),
          definition,
        ),
      registerValidator: (validator) =>
        add(validators, 'Validator', validator.name, validator),
      registerStage(stage) {
        if (BUILTIN_STAGE_IDS.has(stage.id)) {
          throw new KnowledgeGraphConfigurationError(
            `Stage "${stage.id}" is already registered: the name belongs to a built-in stage.`,
            { context: { name: stage.id } },
          );
        }
        if (stage.scope === 'chunk') {
          throw new KnowledgeGraphConfigurationError(
            `Stage "${stage.id}" uses the "chunk" scope, which build() does not run; use "document" and depend on "chunk".`,
            { context: { name: stage.id } },
          );
        }
        return add(stages, 'Stage', stage.id, stage);
      },
    },
  };
}
