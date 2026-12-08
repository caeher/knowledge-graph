import type {
  GraphEdge,
  Provenance,
} from '@caeher/knowledge-graph-graph-model';

export function isProtectedProvenance(provenance: Provenance): boolean {
  return provenance.origin === 'manual' || provenance.origin === 'explicit';
}

/** Relaciones manuales o explícitas nunca se podan ni se degradan por umbrales. */
export function isProtectedRelationship(edge: GraphEdge): boolean {
  return edge.provenance.some(isProtectedProvenance);
}
