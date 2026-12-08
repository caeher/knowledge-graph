import { readFileSync } from 'node:fs';

import { normalizeGraphSnapshotInput } from '@caeher/knowledge-graph-graph-model';
import gremlin from 'gremlin';
import { describe, expect, it } from 'vitest';

import {
  GRAPHSON_VERSIONS,
  GraphsonSerializationError,
  exportGraphson,
  importGraphson,
  type GraphsonVersion,
} from '../src/index.js';
import { sampleSnapshot } from './fixtures.js';

interface Element {
  readonly id: string;
  readonly label: string;
  readonly outV: Element;
  readonly inV: Element;
}

interface Reader {
  read(value: unknown): Element;
}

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
      '@caeher/knowledge-graph-graph-model': 'workspace:*',
    });
  });

  it('is readable by the official Gremlin driver', () => {
    // Los tipos publicados del driver no incluyen estos lectores.
    const { GraphSON2Reader, GraphSON3Reader } = gremlin.structure
      .io as unknown as Record<string, new () => Reader>;
    const readers = {
      '2.0': new GraphSON2Reader!(),
      '3.0': new GraphSON3Reader!(),
    };
    for (const version of ['2.0', '3.0'] as const) {
      const exported = exportGraphson(sampleSnapshot(), { version });
      const [vertex] = exported.vertices
        .map((item) => readers[version].read(item))
        .filter((item) => item.id === 'person-1');
      expect(vertex?.label).toBe('person');
      const edges = exported.edges.map((item) => readers[version].read(item));
      expect(edges.map((edge) => [edge.outV.id, edge.inV.id])).toEqual([
        ['person-1', 'concept-1'],
        ['person-1', 'concept-1'],
      ]);
      const text = JSON.stringify(exported);
      expect(text.includes('g:Map')).toBe(version === '3.0');
      const ids = [...text.matchAll(/"g:Int64","@value":(\d+)/g)];
      expect(new Set(ids.map((match) => match[1])).size).toBe(ids.length);
    }
  });

  it.each(GRAPHSON_VERSIONS)('keeps awkward properties in %s', (version) => {
    const snapshot = normalizeGraphSnapshotInput({
      nodes: [
        {
          id: 'a',
          type: 't',
          label: 'a',
          properties: { value: 1, list: [{ value: 2 }], empty: [], none: null },
        },
      ],
      edges: [
        {
          id: 'e',
          source: 'a',
          target: 'a',
          type: 'T',
          properties: { value: { value: 3 } },
        },
      ],
    });
    const text = JSON.stringify(exportGraphson(snapshot, { version }));
    expect(importGraphson(text)).toEqual(snapshot);
  });

  it('imports vertices created by other databases', () => {
    const int = (value: number) => ({ '@type': 'g:Int32', '@value': value });
    const property = (value: unknown) => ({
      '@type': 'g:VertexProperty',
      '@value': { id: int(0), label: 'x', value },
    });
    const snapshot = importGraphson(
      JSON.stringify({
        version: '3.0',
        vertices: [
          {
            '@type': 'g:Vertex',
            '@value': {
              id: int(1),
              label: 'person',
              properties: {
                name: [property('marko')],
                city: [property('a'), property('b')],
              },
            },
          },
          { '@type': 'g:Vertex', '@value': { id: int(2), label: 'person' } },
        ],
        edges: [
          {
            '@type': 'g:Edge',
            '@value': { id: int(7), label: 'knows', outV: int(1), inV: int(2) },
          },
        ],
      }),
    );
    expect(snapshot.nodes[0]).toMatchObject({
      id: '1',
      label: 'marko',
      properties: { name: 'marko', city: ['a', 'b'] },
    });
    expect(snapshot.edges[0]).toMatchObject({ id: '7', directed: true });
  });
});
