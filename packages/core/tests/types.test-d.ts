import type { Logger, LogSink } from '@knowledge-graph/contracts';
import { expectTypeOf, test } from 'vitest';

import {
  createLogSinkFromBindingsLogger,
  createStructuredLogger,
  type BindingsLogger,
} from '../src/index.js';

test('BindingsLogger adapts into LogSink and Logger options', () => {
  const external: BindingsLogger = {
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
  };

  expectTypeOf(
    createLogSinkFromBindingsLogger(external),
  ).toEqualTypeOf<LogSink>();

  const logger = createStructuredLogger({
    sink: createLogSinkFromBindingsLogger(external),
    level: 'info',
  });

  expectTypeOf(logger).toEqualTypeOf<Logger>();
});
