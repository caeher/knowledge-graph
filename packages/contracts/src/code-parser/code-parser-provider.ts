import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';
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

  canParse(input: ParseCodeFileInput): boolean;

  parseFile(
    input: ParseCodeFileInput,
    ctx: ProcessingContext,
  ): Promise<ParseCodeFileResult>;

  parseProject(
    input: ParseCodeProjectInput,
    ctx: ProcessingContext,
  ): Promise<ParseCodeProjectResult>;
}
