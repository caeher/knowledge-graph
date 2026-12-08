import { describe, expect, it } from 'vitest';

import { UnsafeXmlError, exportGexf, importGexf } from '../src/index.js';
import { sampleSnapshot } from './fixtures.js';
import { hasNetworkx, hostileSnapshot, python } from './interop.js';

describe('GEXF serializer', () => {
  it('round-trips the snapshot including communities and provenance', () => {
    const snapshot = sampleSnapshot();
    const { xml, report } = exportGexf(snapshot, {
      visuals: {
        positions: { 'person-1': { x: 10, y: 20, z: 1 } },
        colors: { 'person-1': '#4e79a7' },
        sizes: { 'person-1': 12 },
      },
      metrics: { 'person-1': { degree: 3 } },
    });
    expect(report.losses).toEqual([]);
    expect(xml).toContain('http://www.gexf.net/1.2draft');
    expect(xml).toContain('viz:position');
    expect(xml).toContain('viz:color');
    expect(xml).toContain('viz:size');
    const { snapshot: restored, visuals } = importGexf(xml);
    expect(restored).toEqual(snapshot);
    expect(visuals.positions?.['person-1']).toEqual({ x: 10, y: 20, z: 1 });
    expect(visuals.colors?.['person-1']).toBe('#4e79a7');
    expect(visuals.sizes?.['person-1']).toBe(12);
  });

  it('reports omitted communities on partial export', () => {
    const { report } = exportGexf(sampleSnapshot(), {
      includeCommunities: false,
    });
    expect(report.losses.map((loss) => loss.code)).toContain(
      'communities-omitted',
    );
  });

  it('rejects malicious XML entity expansions', () => {
    expect(() =>
      importGexf(
        `<?xml version="1.0"?><!DOCTYPE gexf [<!ENTITY boom SYSTEM "http://evil.example/x">]><gexf></gexf>`,
      ),
    ).toThrow(UnsafeXmlError);
  });

  it.skipIf(!hasNetworkx)('emits GEXF that NetworkX can read', () => {
    const { xml } = exportGexf(hostileSnapshot(), {
      metrics: { 'a"<&': { 'm"<&': 1.5 } },
    });
    const code = `import sys,json
from io import BytesIO
import networkx as nx
G=nx.read_gexf(BytesIO(sys.stdin.buffer.read()))
print(json.dumps([list(G.nodes),len(G.edges),G.nodes['a"<&']['metric:m"<&']]))`;
    expect(python(code, xml)).toEqual([['a"<&', 'b'], 2, 1.5]);
  });

  it('keeps text exactly and replaces only what XML cannot store', () => {
    const snapshot = hostileSnapshot();
    const { xml, report } = exportGexf(snapshot);
    expect(report.losses).toEqual([]);
    expect(importGexf(xml).snapshot).toEqual(snapshot);
    const [first] = snapshot.nodes;
    const result = exportGexf({
      ...snapshot,
      nodes: [{ ...first!, content: '\u0001' }],
      edges: [],
      communities: [],
    });
    expect(result.report.losses.map((loss) => loss.code)).toEqual([
      'characters-replaced',
    ]);
  });

  it('reads metrics back and reports unusable visuals', () => {
    const metrics = { 'person-1': { degree: 2 } };
    const { xml, report } = exportGexf(sampleSnapshot(), {
      metrics,
      visuals: { positions: { 'person-1': { x: Number.NaN, y: 0 } } },
    });
    expect(importGexf(xml).metrics).toEqual(metrics);
    expect(report.losses.map((loss) => loss.code)).toEqual(['visuals-omitted']);
  });

  it('reads files from other tools', () => {
    const { snapshot } = importGexf(`<gexf><graph>
<attributes class="node"><attribute id="0" title="age" type="integer"/><attribute id="1" title="type" type="string"/></attributes>
<nodes><node id="a" label="A"><attvalues><attvalue for="0" value="3"/><attvalue for="1" value="person"/></attvalues></node><node id="b"/></nodes>
<edges><edge source="a" target="b"/><edge source="a" target="b" type="directed"/></edges>
</graph></gexf>`);
    expect(snapshot.nodes[0]).toMatchObject({
      type: 'person',
      label: 'A',
      properties: { age: 3 },
    });
    expect(snapshot.edges.map((edge) => edge.directed).sort()).toEqual([
      false,
      true,
    ]);
  });
});
