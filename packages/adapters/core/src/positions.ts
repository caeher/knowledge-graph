import {
  hashString,
  type GraphView,
  type GraphViewPosition,
} from '@caeher/knowledge-graph-graph-view';

/**
 * Posición de un nodo. Sin layout, reparte los nodos en un círculo según su id: todos se ven
 * y cada uno aparece siempre en el mismo sitio.
 */
export function nodePosition(
  view: GraphView,
  nodeId: string,
): GraphViewPosition {
  const position = view.positions.nodes[nodeId];
  if (position !== undefined) {
    return position;
  }
  const radius = 20 * Math.sqrt(Math.max(view.elements.nodes.length, 1));
  const angle = ((hashString(nodeId) % 3600) / 1800) * Math.PI;
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
}
