import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';

import type {
  ExtractEntitiesInput,
  ExtractEntitiesOptions,
  ExtractEntitiesResult,
} from './entity-types.js';

/**
 * Contrato portable para extraer entidades con evidencia localizable en el texto
 * sin acoplar diccionarios, reglas ni modelos concretos.
 */
export interface EntityProvider extends Provider<'entity'> {
  extract(
    input: ExtractEntitiesInput,
    ctx: ProcessingContext,
    options?: ExtractEntitiesOptions | undefined,
  ): Promise<ExtractEntitiesResult>;
}
