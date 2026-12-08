import {
  assertNotCancelled,
  createDeterministicEmbeddingProvider,
  KnowledgeGraphCancelledError,
  KnowledgeGraphProviderError,
  type EmbeddingProvider,
  type LlmGenerateInput,
  type LlmProvider,
  type ProcessingContext,
  type Provider,
} from '@caeher/knowledge-graph-contracts';

export interface MockLlmOptions {
  /** Respuesta a cada petición. Por defecto `ok`. */
  readonly reply?:
    ((input: LlmGenerateInput) => string | Promise<string>) | undefined;
  /** Respuesta en JSON a las peticiones estructuradas. Por defecto `{}`. */
  readonly structured?: ((input: LlmGenerateInput) => unknown) | undefined;
}

export interface MockLlmProvider extends LlmProvider {
  /** Peticiones recibidas, en orden. */
  readonly requests: readonly LlmGenerateInput[];
}

const words = (text: string): number =>
  text.split(/\s+/).filter(Boolean).length;

/** Modelo de lenguaje simulado, sin red: responde lo que se le indique. */
export function createMockLlmProvider({
  reply = () => 'ok',
  structured = () => ({}),
}: MockLlmOptions = {}): MockLlmProvider {
  const requests: LlmGenerateInput[] = [];
  const receive = (input: LlmGenerateInput, ctx: ProcessingContext): void => {
    assertNotCancelled(ctx);
    requests.push(input);
  };
  const usage = (input: LlmGenerateInput, text: string) => {
    const promptTokens = input.messages.reduce(
      (total, { content }) => total + words(content),
      0,
    );
    const completionTokens = words(text);
    return {
      promptTokens,
      completionTokens,
      totalTokens: promptTokens + completionTokens,
    };
  };
  return {
    name: 'mock-llm',
    version: '1.0.0',
    kind: 'llm',
    execution: 'local',
    capabilities: ['streaming', 'structured_output'],
    defaultModel: 'mock',
    requests,
    async generate(input, ctx) {
      receive(input, ctx);
      const text = await reply(input);
      return { text, usage: usage(input, text), finishReason: 'stop' };
    },
    async *generateStream(input, ctx) {
      receive(input, ctx);
      const text = await reply(input);
      for (const delta of text.match(/\S+\s*/g) ?? []) {
        assertNotCancelled(ctx);
        yield { kind: 'text_delta', delta };
      }
      yield { kind: 'usage', usage: usage(input, text) };
      yield { kind: 'done', finishReason: 'stop' };
    },
    async generateStructured(input, ctx) {
      receive(input, ctx);
      const parsed = await structured(input);
      const rawText = JSON.stringify(parsed);
      return {
        rawText,
        parsed,
        usage: usage(input, rawText),
        finishReason: 'stop',
      };
    },
  };
}

/** Embeddings reproducibles a partir del texto, sin significado. */
export function createMockEmbeddingProvider(dimensions = 8): EmbeddingProvider {
  return createDeterministicEmbeddingProvider({
    name: 'mock-embedding',
    space: { model: 'mock', dimensions, normalization: 'unit' },
  });
}

export interface ProviderFaults {
  /** Espera antes de cada llamada; respeta la señal de cancelación. */
  readonly latencyMs?: number | undefined;
  /**
   * Error de cada llamada, o `undefined` para dejarla pasar. `call` empieza en 1 y cuenta
   * las llamadas a todos los métodos. `true` falla siempre.
   */
  readonly fail?:
    true | ((method: string, call: number) => Error | undefined) | undefined;
}

const LIFECYCLE = new Set(['initialize', 'healthCheck', 'dispose', 'canParse']);

function wait(milliseconds: number, signal: AbortSignal | undefined) {
  return new Promise<void>((resolve, reject) => {
    const abort = (): void => {
      clearTimeout(timer);
      reject(new KnowledgeGraphCancelledError('Simulated call cancelled.'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, milliseconds);
    if (signal?.aborted === true) {
      abort();
    } else {
      signal?.addEventListener('abort', abort, { once: true });
    }
  });
}

/**
 * Envuelve un provider real para probar cómo reacciona una aplicación a sus fallos. Solo
 * altera los métodos que devuelven promesas.
 */
export function withFaults<P extends Provider>(
  provider: P,
  { latencyMs = 0, fail }: ProviderFaults,
): P {
  let calls = 0;
  return new Proxy(provider, {
    get(target, key) {
      const value: unknown = Reflect.get(target, key, target);
      if (
        typeof value !== 'function' ||
        typeof key !== 'string' ||
        LIFECYCLE.has(key) ||
        value.constructor.name !== 'AsyncFunction'
      ) {
        return typeof value === 'function'
          ? (...args: unknown[]): unknown => Reflect.apply(value, target, args)
          : value;
      }
      return async (...args: unknown[]): Promise<unknown> => {
        calls += 1;
        const call = calls;
        const signal = args
          .map((arg) => (arg as Partial<ProcessingContext> | undefined)?.signal)
          .find((candidate) => candidate instanceof AbortSignal);
        if (latencyMs > 0) {
          await wait(latencyMs, signal);
        }
        const error =
          fail === true
            ? new KnowledgeGraphProviderError(`Simulated failure in ${key}().`)
            : fail?.(key, call);
        if (error !== undefined) {
          throw error;
        }
        return Reflect.apply(value, target, args) as unknown;
      };
    },
  });
}
