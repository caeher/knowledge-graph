import type { LlmProvider } from '@knowledge-graph/contracts';
import type { LlmConformanceObservability } from '../../src/llm/conformance.js';

export interface MinimalLlmDoubleOptions {
  readonly onModel?: ((model: string) => void) | undefined;
}

export function createMinimalLlmConformanceDouble(
  options: MinimalLlmDoubleOptions = {},
): LlmProvider {
  return {
    name: 'minimal-llm-double',
    version: '0.0.0-test',
    kind: 'llm',
    execution: 'local',
    capabilities: ['batch', 'streaming', 'structured_output'],
    defaultModel: 'default-model',
    async generate(input) {
      const model = input.model ?? 'default-model';
      options.onModel?.(model);
      return {
        text: `ok:${model}`,
        usage: { promptTokens: 3, completionTokens: 2, totalTokens: 5 },
        finishReason: 'stop',
      };
    },
    async *generateStream(input) {
      const model = input.model ?? 'default-model';
      options.onModel?.(model);
      yield { kind: 'text_delta', delta: 'stream' };
      yield {
        kind: 'usage',
        usage: { promptTokens: 4, completionTokens: 1, totalTokens: 5 },
      };
      yield { kind: 'done', finishReason: 'stop' };
    },
    async generateStructured(input) {
      const model = input.model ?? 'default-model';
      options.onModel?.(model);
      const structured = input.structuredOutput;
      switch (structured.mode) {
        case 'json_schema': {
          const raw = '{"answer":42}';
          return {
            rawText: raw,
            parsed: JSON.parse(raw) as unknown,
            usage: { promptTokens: 8, completionTokens: 4, totalTokens: 12 },
            finishReason: 'stop',
          };
        }
        case 'instructions': {
          const raw = '{"city":"Madrid"}';
          return {
            rawText: raw,
            parsed: JSON.parse(raw) as unknown,
            usage: { promptTokens: 6, completionTokens: 3, totalTokens: 9 },
            finishReason: 'stop',
          };
        }
        default: {
          const _exhaustive: never = structured;
          throw new Error(
            `Unsupported structured mode: ${String(_exhaustive)}`,
          );
        }
      }
    },
  };
}

export function createObservedLlmConformanceFactory(): {
  readonly factory: {
    create(): {
      provider: LlmProvider;
      observability: LlmConformanceObservability;
    };
  };
} {
  const observedModels: string[] = [];
  const observability: LlmConformanceObservability = {
    get observedModels(): readonly string[] {
      return observedModels;
    },
    reset() {
      observedModels.length = 0;
    },
  };

  return {
    factory: {
      create() {
        observability.reset();
        return {
          provider: createMinimalLlmConformanceDouble({
            onModel: (model) => {
              observedModels.push(model);
            },
          }),
          observability,
        };
      },
    },
  };
}
