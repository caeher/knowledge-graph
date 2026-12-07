import { defineLlmConformanceSuite } from '../src/llm/conformance.js';
import { createObservedLlmConformanceFactory } from './helpers/minimal-llm-double.js';

const { factory } = createObservedLlmConformanceFactory();

defineLlmConformanceSuite({
  suiteName: 'minimal LlmProvider double',
  factory,
});
