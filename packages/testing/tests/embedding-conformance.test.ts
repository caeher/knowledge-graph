import { defineEmbeddingConformanceSuite } from '../src/embedding/conformance.js';
import { createObservedEmbeddingConformanceFactory } from './helpers/minimal-embedding-double.js';

const { factory } = createObservedEmbeddingConformanceFactory();

defineEmbeddingConformanceSuite({
  factory,
  suiteName: 'deterministic embedding conformance',
});
