/** Qué hacer con un nodo que se queda sin evidencia extraída. */
export type OrphanNodePolicy = 'delete' | 'keep' | 'mark';

export const DEFAULT_ORPHAN_NODE_POLICY: OrphanNodePolicy = 'delete';

export function resolveOrphanNodePolicy(
  value: OrphanNodePolicy | undefined,
): OrphanNodePolicy {
  return value ?? DEFAULT_ORPHAN_NODE_POLICY;
}
