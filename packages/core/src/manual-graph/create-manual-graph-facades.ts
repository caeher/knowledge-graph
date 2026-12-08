import type {
  GraphStorageProvider,
  KnowledgeGraphLimits,
  ProcessingContext,
  VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import type { EventBus } from '@caeher/knowledge-graph-event-system';
import type {
  GraphEdge,
  GraphNode,
  GraphTypeRegistry,
  NodeInput,
} from '@caeher/knowledge-graph-graph-model';

import type {
  GraphEdgesFacade,
  GraphNodesFacade,
  KnowledgeGraph,
  ManualEdgeInput,
} from '../knowledge-graph-types.js';
import type { GraphEventBuffer } from './graph-event-buffer.js';
import {
  type ManualGraphServiceContext,
  manualAddEdge,
  manualAddManyEdges,
  manualAddManyNodes,
  manualAddNode,
  manualGetEdge,
  manualGetNode,
  manualHasEdge,
  manualHasNode,
  manualRemoveEdge,
  manualRemoveNode,
  manualUpdateEdge,
  manualUpdateNode,
  manualUpsertEdge,
  manualUpsertNode,
} from './manual-graph-service.js';

export interface ManualGraphFacadeDeps {
  readonly graph: KnowledgeGraph;
  readonly storage: GraphStorageProvider;
  readonly vectorStorage: VectorStorageProvider | undefined;
  readonly types: GraphTypeRegistry;
  readonly limits: KnowledgeGraphLimits;
  readonly events: EventBus;
  readonly eventBuffer: GraphEventBuffer | undefined;
  readonly vectorCollections: readonly string[];
  readonly indexedCollections: (
    ctx: ProcessingContext,
  ) => Promise<readonly string[]>;
}

function buildServiceContext(
  deps: ManualGraphFacadeDeps,
): ManualGraphServiceContext {
  return {
    storage: deps.storage,
    vectorStorage: deps.vectorStorage,
    types: deps.types,
    limits: deps.limits,
    events: deps.events,
    eventBuffer: deps.eventBuffer,
    vectorCollections: deps.vectorCollections,
    indexedCollections: deps.indexedCollections,
    processingContext: deps.graph.createProcessingContext(),
  };
}

export function createManualGraphNodesFacade(
  deps: ManualGraphFacadeDeps,
): GraphNodesFacade {
  const service = () => buildServiceContext(deps);
  return {
    get graph(): KnowledgeGraph {
      return deps.graph;
    },
    add(input: NodeInput): Promise<GraphNode> {
      return manualAddNode(service(), input);
    },
    addMany(inputs: readonly NodeInput[]): Promise<readonly GraphNode[]> {
      return manualAddManyNodes(service(), inputs);
    },
    upsert(input: NodeInput): Promise<GraphNode> {
      return manualUpsertNode(service(), input);
    },
    get(id: string): Promise<GraphNode | undefined> {
      return manualGetNode(service(), id);
    },
    has(id: string): Promise<boolean> {
      return manualHasNode(service(), id);
    },
    update(
      id: string,
      patch: Partial<Omit<NodeInput, 'id'>>,
    ): Promise<GraphNode> {
      return manualUpdateNode(service(), id, patch);
    },
    remove(id: string): Promise<boolean> {
      return manualRemoveNode(service(), id);
    },
  };
}

export function createManualGraphEdgesFacade(
  deps: ManualGraphFacadeDeps,
): GraphEdgesFacade {
  const service = () => buildServiceContext(deps);
  return {
    get graph(): KnowledgeGraph {
      return deps.graph;
    },
    add(input: ManualEdgeInput): Promise<GraphEdge> {
      return manualAddEdge(service(), input);
    },
    addMany(inputs: readonly ManualEdgeInput[]): Promise<readonly GraphEdge[]> {
      return manualAddManyEdges(service(), inputs);
    },
    upsert(input: ManualEdgeInput): Promise<GraphEdge> {
      return manualUpsertEdge(service(), input);
    },
    get(id: string): Promise<GraphEdge | undefined> {
      return manualGetEdge(service(), id);
    },
    has(id: string): Promise<boolean> {
      return manualHasEdge(service(), id);
    },
    update(
      id: string,
      patch: Partial<Omit<ManualEdgeInput, 'id' | 'source' | 'target'>>,
    ): Promise<GraphEdge> {
      return manualUpdateEdge(service(), id, patch);
    },
    remove(id: string): Promise<boolean> {
      return manualRemoveEdge(service(), id);
    },
  };
}
