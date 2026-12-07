import { expectTypeOf, it } from 'vitest';

import { defineStage, type StageScope } from '../src/index.js';

it('preserves typed stage outputs', () => {
  const stage = defineStage({
    id: 'parse',
    version: '1',
    scope: 'document',
    run: async () => ({ text: 'hola' as const }),
  });

  expectTypeOf(stage.run).returns.resolves.toEqualTypeOf<{ text: 'hola' }>();
  expectTypeOf(stage.scope).toEqualTypeOf<StageScope>();
});
