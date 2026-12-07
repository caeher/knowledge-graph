import { defineVectorStorageConformanceSuite } from '../src/index.js';
import { createMinimalVectorStorageDouble } from './helpers/minimal-vector-storage-double.js';

defineVectorStorageConformanceSuite({
  suiteName: 'minimal vector storage double',
  factory: {
    create: () => createMinimalVectorStorageDouble(),
  },
});

defineVectorStorageConformanceSuite({
  suiteName: 'minimal vector storage double (filtros limitados)',
  factory: {
    create: () =>
      createMinimalVectorStorageDouble({
        supportedFilterOperators: ['eq', 'exists'],
      }),
  },
});
