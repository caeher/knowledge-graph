import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';
import type {
  ParseDocumentInput,
  ParseDocumentOptions,
  ParseDocumentResult,
} from './parse-types.js';

/**
 * Convierte texto fuente en {@link ParseDocumentResult} conservando bloques,
 * secciones, enlaces y rangos respecto al original.
 */
export interface DocumentParserProvider extends Provider<'parser'> {
  /**
   * Tipos MIME admitidos cuando el provider puede parsear el documento.
   * La comparación ignora parámetros (`; charset=…`) y mayúsculas.
   */
  readonly supportedMimeTypes?: readonly string[] | undefined;
  /** Extensiones admitidas sin punto, p. ej. `md`, `txt`. */
  readonly supportedExtensions?: readonly string[] | undefined;

  canParse(input: ParseDocumentInput): boolean;

  parse(
    input: ParseDocumentInput,
    ctx: ProcessingContext,
    options?: ParseDocumentOptions | undefined,
  ): Promise<ParseDocumentResult>;
}
