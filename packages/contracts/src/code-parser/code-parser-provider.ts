import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';
<<<<<<< HEAD
import type {
  ParseCodeFileInput,
  ParseCodeFileResult,
  ParseCodeProjectInput,
  ParseCodeProjectResult,
} from './code-parser-types.js';

/**
 * Extrae símbolos, referencias y rangos de archivos de código.
 * Las gramáticas y consultas se inyectan por lenguaje; el núcleo no conoce Tree-sitter.
 */
export interface CodeParserProvider extends Provider<'code-parser'> {
  readonly supportedExtensions?: readonly string[] | undefined;
=======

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
>>>>>>> 5c508b6aa92cc5999f0bc76fc8053c4067124e85

  canParse(input: ParseCodeFileInput): boolean;

  parseFile(
    input: ParseCodeFileInput,
    ctx: ProcessingContext,
<<<<<<< HEAD
  ): Promise<ParseCodeFileResult>;

  parseProject(
    input: ParseCodeProjectInput,
    ctx: ProcessingContext,
  ): Promise<ParseCodeProjectResult>;
=======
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
>>>>>>> 5c508b6aa92cc5999f0bc76fc8053c4067124e85
}
