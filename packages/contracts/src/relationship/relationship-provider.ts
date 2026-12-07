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
  extract(
    input: ExtractRelationshipsInput,
    ctx: ProcessingContext,
    options?: ExtractRelationshipsOptions | undefined,
  ): Promise<ExtractRelationshipsResult>;
}