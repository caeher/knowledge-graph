import { describe, expect, it } from 'vitest';

import { findQuotesMissingFromSource } from '../src/index.js';

describe('findQuotesMissingFromSource', () => {
  it('flags quotes that are absent from the source chunk', () => {
    const issues = findQuotesMissingFromSource(
      'Alice leads the platform team.',
      [
        { quote: 'Alice leads the platform team.' },
        { quote: 'Bob runs security.' },
      ],
    );

    expect(issues).toHaveLength(1);
    expect(issues[0]?.path).toBe('evidence[1].quote');
  });
});
