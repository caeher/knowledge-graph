import type { ProvenanceInput } from '@caeher/knowledge-graph-graph-model';

/** Añade evidencia `manual` si la operación no traía ya una de ese origen. */
export function withManualProvenance(
  provenance: readonly ProvenanceInput[] | undefined,
): readonly ProvenanceInput[] {
  const list = [...(provenance ?? [])];
  if (list.some((entry) => entry.origin === 'manual')) {
    return list;
  }
  return [...list, { origin: 'manual' }];
}
