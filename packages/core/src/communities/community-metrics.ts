import type { GraphEdge, GraphNode } from '@caeher/knowledge-graph-graph-model';

export interface CommunityGraphMetrics {
  readonly size: number;
  readonly internalDensity: number;
  readonly conductance: number;
  readonly externalConnections: number;
  readonly representativeNodeIds: readonly string[];
}

function degreeMap(
  nodeIds: readonly string[],
  edges: readonly GraphEdge[],
  directed: boolean,
): Map<string, number> {
  const degree = new Map<string, number>();
  for (const id of nodeIds) {
    degree.set(id, 0);
  }
  const bump = (id: string, weight: number) => {
    degree.set(id, (degree.get(id) ?? 0) + weight);
  };
  for (const edge of edges) {
    bump(edge.source, edge.weight);
    if (!directed && edge.source !== edge.target) {
      bump(edge.target, edge.weight);
    }
  }
  return degree;
}

export function computeCommunityMetrics(
  memberNodeIds: readonly string[],
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
  directed: boolean,
): CommunityGraphMetrics {
  const members = new Set(memberNodeIds);
  const size = memberNodeIds.length;
  let internal = 0;
  let cut = 0;
  const internalDegree = new Map<string, number>();
  for (const id of memberNodeIds) {
    internalDegree.set(id, 0);
  }

  for (const edge of edges) {
    const sourceIn = members.has(edge.source);
    const targetIn = members.has(edge.target);
    if (sourceIn && targetIn) {
      internal += edge.weight;
      internalDegree.set(
        edge.source,
        (internalDegree.get(edge.source) ?? 0) + edge.weight,
      );
      if (edge.source !== edge.target) {
        internalDegree.set(
          edge.target,
          (internalDegree.get(edge.target) ?? 0) + edge.weight,
        );
      }
    } else if (sourceIn || targetIn) {
      cut += edge.weight;
    }
  }

  const possible =
    size < 2 ? 0 : directed ? size * (size - 1) : (size * (size - 1)) / 2;
  const internalDensity = possible === 0 ? 0 : internal / possible;

  const allIds = nodes.map((node) => node.id);
  const degree = degreeMap(allIds, edges, directed);
  let volume = 0;
  let complementVolume = 0;
  for (const node of nodes) {
    const value = degree.get(node.id) ?? 0;
    if (members.has(node.id)) {
      volume += value;
    } else {
      complementVolume += value;
    }
  }
  const denom = Math.min(volume, complementVolume);
  const conductance = denom === 0 ? 0 : cut / denom;

  const representativeNodeIds = [...memberNodeIds]
    .sort((left, right) => {
      const degreeDelta =
        (internalDegree.get(right) ?? 0) - (internalDegree.get(left) ?? 0);
      if (degreeDelta !== 0) {
        return degreeDelta;
      }
      return left.localeCompare(right);
    })
    .slice(0, 3);

  return {
    size,
    internalDensity,
    conductance,
    externalConnections: cut,
    representativeNodeIds,
  };
}
