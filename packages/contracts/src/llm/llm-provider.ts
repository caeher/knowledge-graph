import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';
import type {
  LlmGenerateInput,
  LlmGenerateOptions,
  LlmGenerateResult,
  LlmModelDescriptor,
  LlmStructuredGenerateInput,
  LlmStructuredGenerateResult,
  LlmStreamEvent,
} from './llm-types.js';

/**
 * Contrato portable para modelos de lenguaje: generación, streaming opcional,
 * salida estructurada y métricas de uso de tokens.
 */
export interface LlmProvider extends Provider<'llm'> {
  readonly defaultModel?: string | undefined;
  readonly models?: readonly LlmModelDescriptor[] | undefined;

  generate(
    input: LlmGenerateInput,
    ctx: ProcessingContext,
    options?: LlmGenerateOptions | undefined,
  ): Promise<LlmGenerateResult>;

  generateStream?(
    input: LlmGenerateInput,
    ctx: ProcessingContext,
    options?: LlmGenerateOptions | undefined,
  ): AsyncIterable<LlmStreamEvent>;

  generateStructured?(
    input: LlmStructuredGenerateInput,
    ctx: ProcessingContext,
    options?: LlmGenerateOptions | undefined,
  ): Promise<LlmStructuredGenerateResult>;
}
