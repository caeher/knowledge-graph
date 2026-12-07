import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';

import type {
  ExtractKeywordsInput,
  ExtractKeywordsOptions,
  ExtractKeywordsResult,
} from './keyword-types.js';

/**
 * Contrato portable para extraer términos relevantes de un documento sin acoplar
 * YAKE, TF-IDF ni stopwords concretas.
 */
export interface KeywordProvider extends Provider<'keyword'> {
  extract(
    input: ExtractKeywordsInput,
    ctx: ProcessingContext,
    options?: ExtractKeywordsOptions | undefined,
  ): Promise<ExtractKeywordsResult>;
}
