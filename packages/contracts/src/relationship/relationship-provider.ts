import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';

import type {
  ExtractRelationshipsInput,
  ExtractRelationshipsOptions,
  ExtractRelationshipsResult,
} from './relationship-types.js';

/**
 * Contrato portable para extraer relaciones con evidencia documental sin acoplar
 * reglas, LLM ni fuentes estructurales concretas.
 */
export interface RelationshipProvider extends Provider<'relationship'> {
  /**
   * `chunk` (por defecto): el resultado solo depende de la entrada y puede guardarse
   * en caché. `corpus`: depende de otros documentos, así que se recalcula en cada
   * construcción, después de {@link RelationshipProvider.prepare}.
   */
  readonly scope?: 'chunk' | 'corpus' | undefined;
  /** Extractores agrupados; permite ejecutar cada uno en su alcance. */
  readonly members?: readonly RelationshipProvider[] | undefined;
  /** Recibe todas las entradas del corpus antes de la primera extracción. */
  prepare?(
    corpus: readonly ExtractRelationshipsInput[],
    ctx: ProcessingContext,
  ): Promise<void>;
  extract(
    input: ExtractRelationshipsInput,
    ctx: ProcessingContext,
    options?: ExtractRelationshipsOptions | undefined,
  ): Promise<ExtractRelationshipsResult>;
}
