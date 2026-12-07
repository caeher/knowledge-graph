import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';
import type {
  SourceDocumentPayload,
  SourceListingEntry,
} from './source-types.js';

/**
 * Contrato portable de fuentes documentales (carpetas, APIs remotas, etc.).
 * El listado debe ser perezoso (iterador asíncrono) para no materializar todo el inventario.
 */
export interface SourceProvider extends Provider<'source'> {
  list(ctx: ProcessingContext): AsyncIterable<SourceListingEntry>;

  read(
    entry: SourceListingEntry,
    ctx: ProcessingContext,
  ): Promise<SourceDocumentPayload>;
}
