import { expect } from '../expect.js';
import { requires, rule, type KindSpec } from '../rule.js';

export const llmSpec: KindSpec<'llm'> = {
  operation: ({ provider }, ctx) =>
    provider.generate({ messages: [{ role: 'user', content: 'ping' }] }, ctx),
  rules: [
    rule(
      'generate',
      'generate devuelve texto, uso de tokens y motivo de fin válidos',
      async ({ provider, workspaceA }) => {
        const result = await provider.generate(
          { messages: [{ role: 'user', content: 'ping' }] },
          workspaceA,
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
      },
    ),
    rule(
      'model-override',
      'respeta el modelo indicado en la entrada',
      async ({ provider, workspaceA, options }) => {
        const overrideModel = 'conformance-override-model';
        await provider.generate(
          {
            messages: [{ role: 'user', content: 'model probe' }],
            model: overrideModel,
          },
          workspaceA,
        );
        if (options.observedModels !== undefined) {
          expect(options.observedModels()).toContain(overrideModel);
        }
      },
    ),
    rule(
      'streaming',
      'streaming emite deltas de texto y cierre cuando está declarado',
      async ({ provider, workspaceA }) => {
        requires(provider, 'streaming');
        if (provider.generateStream === undefined) {
          throw new Error(
            'the capability is declared but generateStream() is missing.',
          );
        }
        const events = [];
        for await (const event of provider.generateStream(
          { messages: [{ role: 'user', content: 'stream' }] },
          workspaceA,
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
      },
    ),
    rule(
      'structured-schema',
      'structured_output devuelve JSON en modo json_schema cuando está declarado',
      async ({ provider, workspaceA }) => {
        requires(provider, 'structured_output');
        if (provider.generateStructured === undefined) {
          throw new Error(
            'the capability is declared but generateStructured() is missing.',
          );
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
          workspaceA,
        );
        expect(result.rawText.length).toBeGreaterThan(0);
        expect(
          typeof (result.parsed as { answer?: unknown }).answer,
          'typeof answer',
        ).toBe('number');
        expect(result.usage.totalTokens).toBeGreaterThanOrEqual(0);
        expect(result.finishReason).toBe('stop');
      },
    ),
    rule(
      'structured-instructions',
      'structured_output admite modo instructions cuando está declarado',
      async ({ provider, workspaceA }) => {
        requires(provider, 'structured_output');
        if (provider.generateStructured === undefined) {
          throw new Error(
            'the capability is declared but generateStructured() is missing.',
          );
        }
        const result = await provider.generateStructured(
          {
            messages: [{ role: 'user', content: 'City name' }],
            structuredOutput: {
              mode: 'instructions',
              instructions: 'Return {"city":"string"}',
            },
          },
          workspaceA,
        );
        expect(result.rawText.length).toBeGreaterThan(0);
        expect(
          typeof (result.parsed as { city?: unknown }).city,
          'typeof city',
        ).toBe('string');
      },
    ),
  ],
};
