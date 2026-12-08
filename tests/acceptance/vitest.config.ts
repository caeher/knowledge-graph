import { mergeConfig } from 'vitest/config';

import shared from '../../vitest.config.js';

export default mergeConfig(shared, {
  test: { testTimeout: 300_000, hookTimeout: 600_000 },
});
