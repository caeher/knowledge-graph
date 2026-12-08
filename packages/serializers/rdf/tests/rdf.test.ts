import { readFileSync } from 'node:fs';

import {
  normalizeGraphSnapshotInput,
  type GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';
import { Parser, Writer, type Quad } from 'n3';
import { describe, expect, it } from 'vitest';

import {
  KG_CONFIDENCE,
  KG_WEIGHT,
  RDF_FORMATS,
  RdfSerializationError,
  exportRdf,
  importRdf,
} from '../src/index.js';
import { sampleSnapshot } from './fixtures.js';

/** Lee con N3.js, un procesador RDF independiente de este paquete. */
function parseWithN3(format: 'turtle' | 'nquads', body: string): Quad[] {
  return new Parser({
    format: format === 'turtle' ? 'text/turtle' : 'application/n-quads',
  }).parse(body);
}

function hostileSnapshot(): GraphSnapshot {
  const text = 'C:\\new\\table "q" \n\r\t \u{1f600} \\';
  return normalizeGraphSnapshotInput({
    nodes: [
      {
        id: 'a/b c"<>',
        type: 't',
        label: text,
        content: text,
        aliases: [text, "'x'"],
        properties: { path: text },
        weight: 1e-9,
      },
      { id: 'https://example.org/x', type: 't', label: 'x' },
    ],
    edges: [
      {
        id: 'e',
        source: 'a/b c"<>',
        target: 'https://example.org/x',
        type: 'T U',
        weight: 1e21,
      },
    ],
  });
}

describe('RDF serializer', () => {
  it('round-trips Turtle and N-Quads', () => {
    const snapshot = sampleSnapshot();
    const turtle = exportRdf(snapshot, { format: 'turtle' });
    const nquads = exportRdf(snapshot, { format: 'nquads' });
    expect(importRdf(turtle, { format: 'turtle' })).toEqual(snapshot);
    expect(importRdf(nquads, { format: 'nquads' })).toEqual(snapshot);
  });

  it('keeps attributes of two parallel relationships distinct', () => {
    const restored = importRdf(
      exportRdf(sampleSnapshot(), { format: 'turtle' }),
      {
        format: 'turtle',
      },
    );
    const first = restored.edges.find((edge) => edge.id === 'edge-a');
    const second = restored.edges.find((edge) => edge.id === 'edge-b');
    expect(first?.weight).toBe(0.4);
    expect(first?.confidence).toBe(0.9);
    expect(first?.properties.note).toBe('first');
    expect(second?.weight).toBe(0.1);
    expect(second?.confidence).toBe(0.2);
    expect(second?.properties.note).toBe('second');
    expect(second?.provenance[0]?.method).toBe('llm');
  });

  it.each(RDF_FORMATS)('is valid %s for an external processor', (format) => {
    for (const snapshot of [sampleSnapshot(), hostileSnapshot()]) {
      const quads = parseWithN3(format, exportRdf(snapshot, { format }));
      for (const edge of snapshot.edges) {
        const subject = `https://knowledge-graph.dev/edge/${edge.id}`;
        const value = (predicate: string) =>
          quads.find(
            (quad) =>
              quad.subject.value === subject &&
              quad.predicate.value === predicate,
          )?.object.value;
        expect(Number(value(KG_WEIGHT))).toBe(edge.weight);
        expect(Number(value(KG_CONFIDENCE))).toBe(edge.confidence);
      }
      const texts = quads.map((quad) => quad.object.value);
      for (const node of snapshot.nodes) {
        expect(texts).toContain(node.label);
      }
    }
  });

  it('writes each evidence to its own named graph in N-Quads', () => {
    const quads = parseWithN3(
      'nquads',
      exportRdf(sampleSnapshot(), { format: 'nquads' }),
    );
    const graphs = quads
      .map((quad) => quad.graph.value)
      .filter((graph) => graph.includes('/provenance/'));
    expect(new Set(graphs).size).toBe(2);
  });

  it.each(RDF_FORMATS)('reads %s rewritten by another tool', (format) => {
    for (const snapshot of [sampleSnapshot(), hostileSnapshot()]) {
      const body = exportRdf(snapshot, { format });
      expect(importRdf(body, { format })).toEqual(snapshot);
      const writer = new Writer({
        format: format === 'turtle' ? 'text/turtle' : 'application/n-quads',
        prefixes: {
          k: 'https://knowledge-graph.dev/ns#',
          n: 'https://knowledge-graph.dev/node/',
        },
      });
      writer.addQuads(parseWithN3(format, body));
      let rewritten = '';
      writer.end((_error, result: string) => {
        rewritten = result;
      });
      expect(rewritten).not.toBe(body);
      expect(importRdf(rewritten, { format })).toEqual(snapshot);
    }
  });

  it('reads abbreviated Turtle', () => {
    const snapshot = importRdf(
      `PREFIX kg: <https://knowledge-graph.dev/ns#>
@base <https://example.org/> . # comment
<a#1> a kg:Node ; kg:nodeType 'person' ; kg:label """Ada "L" """@en ;
  kg:aliases "x", "y" ; kg:weight 2.5 ; kg:hasProvenance [ kg:origin "manual" ] ; .
_:b a kg:Node; kg:nodeType "t"; kg:label "b"; kg:weight 3.
<r> a kg:Relationship; kg:relationshipType "R"; kg:source <a#1>; kg:target _:b; kg:directed false.`,
      { format: 'turtle' },
    );
    const ada = snapshot.nodes.find((node) => node.type === 'person');
    expect(ada).toMatchObject({
      id: 'https://example.org/a#1',
      label: 'Ada "L" ',
      aliases: ['x', 'y'],
      weight: 2.5,
      provenance: [{ origin: 'manual' }],
    });
    expect(snapshot.edges[0]).toMatchObject({
      source: 'https://example.org/a#1',
      target: '_:b',
      directed: false,
    });
    expect(() =>
      importRdf('<a> <b> "unterminated .', { format: 'turtle' }),
    ).toThrow(RdfSerializationError);
  });

  it('does not add runtime dependencies beyond graph-model', () => {
    const manifest = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { readonly dependencies?: Readonly<Record<string, string>> };
    expect(manifest.dependencies).toEqual({
      '@caeher/knowledge-graph-graph-model': 'workspace:*',
    });
  });
});
