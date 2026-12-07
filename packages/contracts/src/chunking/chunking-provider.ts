import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';

import type {
  ChunkDocumentInput,
  ChunkDocumentOptions,
  ChunkDocumentResult,
} from './chunking-types.js';

/**
 * Contrato portable para segmentar un documento parseado en fragmentos con
 * rangos localizables en el texto original.
 */
export interface ChunkingProvider extends Provider<'chunking'> {
  chunk(
    input: ChunkDocumentInput,
    ctx: ProcessingContext,
    options?: ChunkDocumentOptions | undefined,
  ): Promise<ChunkDocumentResult>;
}
