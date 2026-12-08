import type { EntityExtractionType } from '@caeher/knowledge-graph-contracts';

export interface EntityDictionaryEntry {
  readonly canonical: string;
  readonly type: EntityExtractionType;
  /** Términos a buscar, incluyendo la forma canónica y alias. */
  readonly terms: readonly string[];
  readonly confidence?: number | undefined;
}
