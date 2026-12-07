import { expectTypeOf, test } from 'vitest';

import type { Logger } from '../src/logging.js';
import type { ProviderLogger } from '../src/provider-context.js';

test('ProviderLogger matches the provider-facing subset of Logger', () => {
  expectTypeOf<ProviderLogger>().toEqualTypeOf<
    Pick<Logger, 'debug' | 'info' | 'warn' | 'error'>
  >();
});
