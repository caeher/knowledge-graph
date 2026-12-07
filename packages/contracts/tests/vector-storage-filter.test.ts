import { matchesVectorStorageFilter } from '../src/vector-storage/vector-storage-filter.js';
import { describe, expect, it } from 'vitest';

describe('matchesVectorStorageFilter', () => {
  const metadata = {
    tier: 'gold',
    count: 3,
    flag: true,
    nested: { label: 'alpha' },
  };

  it('evalúa eq, and y exists sobre metadatos', () => {
    expect(
      matchesVectorStorageFilter(
        {
          op: 'and',
          filters: [
            {
              op: 'eq',
              field: { path: 'nested.label' },
              value: 'alpha',
            },
            { op: 'exists', field: { path: 'tier' } },
          ],
        },
        metadata,
      ),
    ).toBe(true);
  });

  it('evalúa comparaciones numéricas', () => {
    expect(
      matchesVectorStorageFilter(
        {
          op: 'gte',
          field: { path: 'count' },
          value: 3,
        },
        metadata,
      ),
    ).toBe(true);
  });
});
