import type {
  Community,
  GraphEdge,
  GraphMetadata,
  GraphNode,
  GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';
import { normalizeGraphMetadataInput } from '@caeher/knowledge-graph-graph-model';

export interface WorkingGraph {
  metadata: GraphMetadata;
  readonly nodes: Map<string, GraphNode>;
  readonly edges: Map<string, GraphEdge>;
  readonly communities: Map<string, Community>;
}

const EMPTY_METADATA = normalizeGraphMetadataInput({});

export function emptyWorkingGraph(): WorkingGraph {
  return {
    metadata: EMPTY_METADATA,
    nodes: new Map(),
    edges: new Map(),
    communities: new Map(),
  };
}

export function workingGraphFromSnapshot(
  snapshot: GraphSnapshot,
): WorkingGraph {
  return {
    metadata: snapshot.metadata,
    nodes: new Map(snapshot.nodes.map((node) => [node.id, node])),
    edges: new Map(snapshot.edges.map((edge) => [edge.id, edge])),
    communities: new Map(
      snapshot.communities.map((community) => [community.id, community]),
    ),
  };
}

export function mergeWorkingGraph(
  working: WorkingGraph,
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
  communities: readonly Community[] = [],
): void {
  for (const node of nodes) {
    working.nodes.set(node.id, node);
  }
  for (const edge of edges) {
    working.edges.set(edge.id, edge);
  }
  for (const community of communities) {
    working.communities.set(community.id, community);
  }
}

export function workingGraphToSnapshot(working: WorkingGraph): GraphSnapshot {
  return {
    metadata: working.metadata,
    nodes: [...working.nodes.values()],
    edges: [...working.edges.values()],
    communities: [...working.communities.values()],
  };
}
