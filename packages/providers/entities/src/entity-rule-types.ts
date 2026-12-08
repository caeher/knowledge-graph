import type { EntityExtractionType } from '@caeher/knowledge-graph-contracts';

export interface EntityRuleDefinition {
  readonly id: string;
  readonly type: EntityExtractionType;
  /** Patrón JavaScript; se compila con {@link EntityRuleDefinition.flags}. */
  readonly pattern: string;
  readonly flags?: string | undefined;
  readonly confidence?: number | undefined;
  /**
   * Índice del grupo de captura que alimenta el texto de la mención (por defecto `0`).
   */
  readonly captureGroup?: number | undefined;
}
