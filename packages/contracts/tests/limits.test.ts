import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';

import {
  KnowledgeGraphValidationError,
  assertBatchSizeWithinLimit,
  assertDocumentSizeWithinLimit,
  assertPropertyLengthWithinLimit,
  normalizeKnowledgeGraphLimits,
} from '../src/index.js';

describe('KnowledgeGraphLimits', () => {
  it('rejects non-positive limits', () => {
    expect(() => normalizeKnowledgeGraphLimits({ maxBatchItems: 0 })).toThrow(
      KnowledgeGraphValidationError,
    );
  });

  it('asserts document, property and batch bounds', () => {
    const limits = normalizeKnowledgeGraphLimits({ maxDocumentBytes: 10 });

    expect(() => assertDocumentSizeWithinLimit(11, limits)).toThrow(
      KnowledgeGraphValidationError,
    );
    expect(() =>
      assertPropertyLengthWithinLimit('node.label', 100, {
        ...limits,
        maxPropertyLength: 5,
      }),
    ).toThrow(/maxPropertyLength/);
    expect(() =>
      assertBatchSizeWithinLimit(3, { ...limits, maxBatchItems: 2 }),
    ).toThrow(/maxBatchItems/);
  });

  it('accepts sizes within limits', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100 }), (maxItems) => {
        const limits = normalizeKnowledgeGraphLimits({
          maxBatchItems: maxItems,
        });
        expect(() =>
          assertBatchSizeWithinLimit(maxItems, limits),
        ).not.toThrow();
      }),
    );
  });
});
