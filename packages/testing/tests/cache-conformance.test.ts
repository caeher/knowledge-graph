import { defineCacheConformanceSuite } from '../src/index.js';
import { createMinimalCacheDouble } from './helpers/minimal-cache-double.js';

defineCacheConformanceSuite({
  suiteName: 'minimal cache double conformance',
  factory: {
    create: () => createMinimalCacheDouble(),
  },
});
