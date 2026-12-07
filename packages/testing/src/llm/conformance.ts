import {
  supports,
  type LlmProvider,
  type ProcessingContext,
} from '@knowledge-graph/contracts';
import { beforeEach, describe, expect, it } from 'vitest';

import { createTestProcessingContext } from '../processing-context.js';

export interface LlmConformanceObservability {
  readonly observedModels: readonly string[];
  reset(): void;
}

export type LlmConformanceFactoryResult =
  | LlmProvider
  | {
      provider: LlmProvider;
      observability: LlmConformanceObservability;
    };

export interface LlmConformanceFactory {
  create(): LlmConformanceFactoryResult | Promise<LlmConformanceFactoryResult>;
  createProcessingContext?:
    ((workspaceRoot: string) => ProcessingContext) | undefined;
  dispose?: ((provider: LlmProvider) => Promise<void>) | undefined;
}

export interface DefineLlmConformanceSuiteOptions {
  readonly factory: LlmConformanceFactory;
  readonly suiteName?: string | undefined;
}

async function openFactory(factory: LlmConformanceFactory): Promise<{
  provider: LlmProvider;
  observability: LlmConformanceObservability | undefined;
}> {
  const created = await factory.create();
  if ('provider' in created) {
    return created;
  }
  return { provider: created, observability: undefined };
}

/**
 * Registra la suite de conformidad de {@link LlmProvider} en el archivo de prueba
 * que la invoca.
 */
export function defineLlmConformanceSuite(
  options: DefineLlmConformanceSuiteOptions,
): void {
  const suiteName = options.suiteName ?? 'LlmProvider conformance suite';
  const createCtx =
    options.factory.createProcessingContext ?? createTestProcessingContext;

  describe(suiteName, () => {
    let provider: LlmProvider;
    let observability: LlmConformanceObservability | undefined;
    let ctx: ProcessingContext;

    beforeEach(async () => {
      observability?.reset();
      const opened = await openFactory(options.factory);
      provider = opened.provider;
      observability = opened.observability;
      observability?.reset();
      ctx = createCtx(`llm-ws-${crypto.randomUUID()}`);
    });

    it('generate devuelve texto, uso de tokens y motivo de fin válidos', async () => {
      const result = await provider.generate(
        { messages: [{ role: 'user', content: 'ping' }] },
        ctx,
      );
      expect(result.text.length).toBeGreaterThan(0);
      expect(result.usage.promptTokens).toBeGreaterThanOrEqual(0);
      expect(result.usage.completionTokens).toBeGreaterThanOrEqual(0);
      expect(result.usage.totalTokens).toBeGreaterThanOrEqual(
        result.usage.promptTokens + result.usage.completionTokens,
      );
      expect(['stop', 'length', 'cancelled', 'content_filter']).toContain(
        result.finishReason,
      );
    });

    it('respeta el modelo indicado en la entrada', async () => {
      const overrideModel = 'conformance-override-model';
      await provider.generate(
        {
          messages: [{ role: 'user', content: 'model probe' }],
          model: overrideModel,
        },
        ctx,
      );
      if (observability !== undefined) {
        expect(observability.observedModels).toContain(overrideModel);
      }
    });

    describe('capacidades declaradas', () => {
      it('streaming emite deltas de texto y cierre cuando está declarado', async () => {
        if (
          !supports(provider, 'streaming') ||
          provider.generateStream === undefined
        ) {
          return;
        }
        const events = [];
        for await (const event of provider.generateStream(
          { messages: [{ role: 'user', content: 'stream' }] },
          ctx,
        )) {
          events.push(event);
        }
        expect(events.some((event) => event.kind === 'text_delta')).toBe(true);
        const done = events.find((event) => event.kind === 'done');
        expect(done).toBeDefined();
        if (done?.kind === 'done') {
          expect(['stop', 'length', 'cancelled', 'content_filter']).toContain(
            done.finishReason,
          );
        }
      });

      it('structured_output devuelve JSON en modo json_schema cuando está declarado', async () => {
        if (
          !supports(provider, 'structured_output') ||
          provider.generateStructured === undefined
        ) {
          return;
        }
        const result = await provider.generateStructured(
          {
            messages: [{ role: 'user', content: 'structured' }],
            structuredOutput: {
              mode: 'json_schema',
              schema: {
                type: 'object',
                properties: { answer: { type: 'number' } },
                required: ['answer'],
                additionalProperties: false,
              },
              schemaName: 'answer_payload',
            },
          },
          ctx,
        );
        expect(result.rawText.length).toBeGreaterThan(0);
        expect(result.parsed).toEqual({ answer: 42 });
        expect(result.usage.totalTokens).toBeGreaterThanOrEqual(0);
        expect(result.finishReason).toBe('stop');
      });

      it('structured_output admite modo instructions cuando está declarado', async () => {
        if (
          !supports(provider, 'structured_output') ||
          provider.generateStructured === undefined
        ) {
          return;
        }
        const result = await provider.generateStructured(
          {
            messages: [{ role: 'user', content: 'City name' }],
            structuredOutput: {
              mode: 'instructions',
              instructions: 'Return {"city":"string"}',
            },
          },
          ctx,
        );
        expect(result.rawText.length).toBeGreaterThan(0);
        expect(result.parsed).toEqual({ city: 'Madrid' });
      });
    });
  });
}
