import { defineGraphStorageConformanceSuite } from '../src/index.js';
import { createMinimalGraphStorageDouble } from './helpers/minimal-graph-storage-double.js';

defineGraphStorageConformanceSuite({
  suiteName: 'minimal graph storage double',
  factory: {
    create: () => createMinimalGraphStorageDouble(),
  },
});
