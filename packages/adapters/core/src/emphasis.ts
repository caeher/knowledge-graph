import type { GraphViewEdge } from '@caeher/knowledge-graph-graph-view';

import type { AdapterHighlight, NodeEmphasis } from './types.js';

export const EMPTY_HIGHLIGHT: AdapterHighlight = {
  selected: new Set(),
  hovered: null,
  highlighted: new Set(),
};

const hasContext = ({ highlighted }: AdapterHighlight): boolean =>
  highlighted.size > 0;

/** Con vecinos o una ruta destacados, el resto se atenúa. */
export function nodeEmphasis(
  highlight: AdapterHighlight,
  nodeId: string,
): NodeEmphasis {
  if (highlight.selected.has(nodeId)) {
    return 'selected';
  }
  if (highlight.hovered === nodeId) {
    return 'hovered';
  }
  if (highlight.highlighted.has(nodeId)) {
    return 'highlighted';
  }
  return hasContext(highlight) ? 'dimmed' : 'normal';
}

/** Una relación destaca solo si lo hacen sus dos extremos. */
export function edgeEmphasis(
  highlight: AdapterHighlight,
  edge: Pick<GraphViewEdge, 'source' | 'target'>,
): 'normal' | 'highlighted' | 'dimmed' {
  if (!hasContext(highlight)) {
    return 'normal';
  }
  const active = (id: string): boolean =>
    highlight.highlighted.has(id) || highlight.selected.has(id);
  return active(edge.source) && active(edge.target) ? 'highlighted' : 'dimmed';
}

/** Nodos cuyo énfasis cambia entre dos estados. */
export function changedEmphasis(
  previous: AdapterHighlight,
  next: AdapterHighlight,
  nodeIds: Iterable<string>,
): ReadonlySet<string> {
  const candidates =
    hasContext(previous) === hasContext(next)
      ? [
          ...previous.selected,
          ...next.selected,
          ...previous.highlighted,
          ...next.highlighted,
          ...(previous.hovered === null ? [] : [previous.hovered]),
          ...(next.hovered === null ? [] : [next.hovered]),
        ]
      : nodeIds;
  const changed = new Set<string>();
  for (const id of candidates) {
    if (nodeEmphasis(previous, id) !== nodeEmphasis(next, id)) {
      changed.add(id);
    }
  }
  return changed;
}
