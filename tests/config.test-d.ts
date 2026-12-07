import { expectTypeOf, test } from 'vitest';

test('strict indexed access and exact optional properties stay enabled', () => {
  const values: string[] = [];
  expectTypeOf(values[0]).toEqualTypeOf<string | undefined>();
  expectTypeOf<{ label: undefined }>().not.toExtend<{
    label?: string;
  }>();
  expectTypeOf<undefined>().not.toExtend<string>();
});
