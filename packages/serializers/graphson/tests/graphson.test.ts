import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  GRAPHSON_VERSIONS,
  GraphsonSerializationError,
  exportGraphson,
  importGraphson,
  type GraphsonVersion,
} from '../src/index.js';
import { sampleSnapshot } from './fixtures.js';

describe('GraphSON serializer', () => {
  it.each(GRAPHSON_VERSIONS)(
    'round-trips a snapshot with explicit version %s',
    (version: GraphsonVersion) => {
      const snapshot = sampleSnapshot();
      const document = exportGraphson(snapshot, { version });
      expect(document.version).toBe(version);
      expect(importGraphson(document)).toEqual(snapshot);
    },
  );

  it('keeps parallel relationship attributes distinct', () => {
    const restored = importGraphson(
      exportGraphson(sampleSnapshot(), { version: '3.0' }),
    );
    const first = restored.edges.find((edge) => edge.id === 'edge-a');
    const second = restored.edges.find((edge) => edge.id === 'edge-b');
    expect(first?.weight).toBe(0.4);
    expect(first?.confidence).toBe(0.9);
    expect(first?.properties.note).toBe('first');
    expect(second?.weight).toBe(0.1);
    expect(second?.confidence).toBe(0.2);
    expect(second?.properties.note).toBe('second');
  });

  it('rejects documents without an explicit version', () => {
    expect(() =>
      importGraphson(
        JSON.stringify({
          vertices: [],
          edges: [],
          communities: [],
          metadata: {},
        }),
      ),
    ).toThrow(GraphsonSerializationError);
  });

  it('does not depend on the RDF adapter', () => {
    const manifest = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { readonly dependencies?: Readonly<Record<string, string>> };
    expect(manifest.dependencies).toEqual({
      '@knowledge-graph/graph-model': 'workspace:*',
    });
  });
});
