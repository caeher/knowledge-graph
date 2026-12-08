import type { ViewGraph } from '@caeher/knowledge-graph-adapter-graphology';

const CURVATURE_STEP = 0.35;

/** Programa de Sigma y curvatura de una relación. */
export interface EdgeShape {
  readonly type: 'line' | 'arrow' | 'curved' | 'curvedArrow';
  readonly curvature: number;
}

/**
 * Abre en abanico las relaciones que unen el mismo par de nodos para que se vean todas. La
 * que queda en el centro sigue siendo recta.
 */
export function edgeShapes(
  graph: ViewGraph,
  nodeIds: Iterable<string>,
): ReadonlyMap<string, EdgeShape> {
  const shapes = new Map<string, EdgeShape>();
  const groups = new Map<string, string[]>();
  const seen = new Set<string>();
  for (const nodeId of nodeIds) {
    if (!graph.hasNode(nodeId)) {
      continue;
    }
    graph.forEachEdge(nodeId, (edge, _attributes, source, target) => {
      if (seen.has(edge)) {
        return;
      }
      seen.add(edge);
      const key = JSON.stringify(
        source < target ? [source, target] : [target, source],
      );
      const group = groups.get(key);
      if (group === undefined) {
        groups.set(key, [edge]);
      } else {
        group.push(edge);
      }
    });
  }
  for (const edges of groups.values()) {
    edges.sort();
    for (const [index, edge] of edges.entries()) {
      const offset = index - (edges.length - 1) / 2;
      // La curvatura se mide desde el origen: en sentido opuesto cambia de lado.
      const side = graph.source(edge) < graph.target(edge) ? 1 : -1;
      const directed = graph.isDirected(edge);
      shapes.set(
        edge,
        offset === 0
          ? { type: directed ? 'arrow' : 'line', curvature: 0 }
          : {
              type: directed ? 'curvedArrow' : 'curved',
              curvature: offset * side * CURVATURE_STEP,
            },
      );
    }
  }
  return shapes;
}
