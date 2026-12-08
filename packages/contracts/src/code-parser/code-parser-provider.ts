import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';

import type {
  ParseCodeFileInput,
  ParseCodeFileOptions,
  ParseCodeFileResult,
  ParseCodeRepositoryInput,
  ParseCodeRepositoryOptions,
  ParseCodeRepositoryResult,
} from './code-parser-types.js';

/**
 * Contrato portable para extraer símbolos, referencias y rangos de código
 * sin acoplar Tree-sitter ni gramáticas concretas.
 */
export interface CodeParserProvider extends Provider<'code-parser'> {
  /** Identificadores de lenguaje que el provider puede analizar. */
  readonly languages: readonly string[];

  canParse(input: ParseCodeFileInput): boolean;

  parseFile(
    input: ParseCodeFileInput,
    ctx: ProcessingContext,
    options?: ParseCodeFileOptions | undefined,
  ): Promise<ParseCodeFileResult>;

  /**
   * Analiza un conjunto de archivos, resuelve importaciones relativas, alias y
   * reexportaciones, y construye el grafo de módulos y símbolos.
   */
  parseRepository(
    input: ParseCodeRepositoryInput,
    ctx: ProcessingContext,
    options?: ParseCodeRepositoryOptions | undefined,
  ): Promise<ParseCodeRepositoryResult>;
}
