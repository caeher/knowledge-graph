import { matchesGraphStorageFilter } from '../src/graph-storage/graph-storage-filter.js';
import { describe, expect, it } from 'vitest';

describe('matchesGraphStorageFilter', () => {
  const record = {
    properties: { count: 3, flag: true, name: 'alpha' },
    metadata: { tier: 'gold' },
    content: 'sample text',
  };

  it('evalúa eq, and y exists', () => {
    expect(
      matchesGraphStorageFilter(
        {
          op: 'and',
          filters: [
            {
              op: 'eq',
              field: { scope: 'properties', path: 'name' },
              value: 'alpha',
            },
            { op: 'exists', field: { scope: 'metadata', path: 'tier' } },
          ],
        },
        record,
      ),
    ).toBe(true);
  });

  it('evalúa comparaciones numéricas', () => {
    expect(
      matchesGraphStorageFilter(
        {
          op: 'gte',
          field: { scope: 'properties', path: 'count' },
          value: 3,
        },
        record,
      ),
    ).toBe(true);
    expect(
      matchesGraphStorageFilter(
        {
          op: 'lt',
          field: { scope: 'properties', path: 'count' },
          value: 2,
        },
        record,
      ),
    ).toBe(false);
  });
});
