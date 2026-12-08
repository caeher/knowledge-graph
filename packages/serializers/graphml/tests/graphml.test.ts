import { describe, expect, it } from 'vitest';

import {
  UnsafeXmlError,
  exportGraphml,
  importGraphml,
  importGraphmlWithMetrics,
} from '../src/index.js';
import { sampleSnapshot } from './fixtures.js';
import { hasNetworkx, hostileSnapshot, python } from './interop.js';

describe('GraphML serializer', () => {
  it('round-trips everything the format stores', () => {
    const snapshot = sampleSnapshot();
    const { xml, report } = exportGraphml(snapshot, {
      metrics: { 'person-1': { degree: 2 } },
    });
    expect(report.losses).toEqual([]);
    expect(xml).toContain('http://graphml.graphdrawing.org/xmlns');
    expect(xml).toContain('edgedefault="directed"');
    const restored = importGraphml(xml);
    expect(restored).toEqual(snapshot);
    expect(xml).toContain('metric:degree');
  });

  it('exports a subgraph and reports omitted communities and provenance', () => {
    const snapshot = sampleSnapshot();
    const { xml, report } = exportGraphml(snapshot, {
      nodeIds: ['person-1'],
      includeCommunities: false,
      includeProvenance: false,
    });
    const restored = importGraphml(xml);
    expect(restored.nodes.map((node) => node.id)).toEqual(['person-1']);
    expect(restored.edges).toEqual([]);
    expect(report.losses.map((loss) => loss.code)).toEqual([
      'communities-omitted',
      'provenance-omitted',
    ]);
  });

  it('rejects DTDs and external entity expansions', () => {
    const xxe = `<?xml version="1.0"?>
<!DOCTYPE graphml [
  <!ENTITY xxe SYSTEM "file:///etc/passwd">
]>
<graphml xmlns="http://graphml.graphdrawing.org/xmlns">
  <graph><node id="&xxe;"/></graph>
</graphml>`;
    expect(() => importGraphml(xxe)).toThrow(UnsafeXmlError);
  });

  it('does not expand unknown entities', () => {
    const xml = exportGraphml(sampleSnapshot()).xml.replace(
      'Ada',
      '&notanentity;Ada',
    );
    const restored = importGraphml(xml);
    const ada = restored.nodes.find((node) => node.id === 'person-1');
    expect(ada?.label).toContain('&notanentity;');
  });

  it.skipIf(!hasNetworkx)('emits GraphML that NetworkX can read', () => {
    const { xml } = exportGraphml(hostileSnapshot(), {
      metrics: { 'a"<&': { 'm"<&': 1.5 } },
    });
    const code = `import sys,json
from io import BytesIO
import networkx as nx
G=nx.read_graphml(BytesIO(sys.stdin.buffer.read()))
print(json.dumps([list(G.nodes),len(G.edges),G.nodes['a"<&']['metric:m"<&']]))`;
    expect(python(code, xml)).toEqual([['a"<&', 'b'], 2, 1.5]);
  });

  it('keeps text exactly and replaces only what XML cannot store', () => {
    const snapshot = hostileSnapshot();
    const { xml, report } = exportGraphml(snapshot);
    expect(report.losses).toEqual([]);
    expect(importGraphml(xml)).toEqual(snapshot);
    const [first] = snapshot.nodes;
    const result = exportGraphml({
      ...snapshot,
      nodes: [{ ...first!, content: '\u0001' }],
      edges: [],
      communities: [],
    });
    expect(result.report.losses.map((loss) => loss.code)).toEqual([
      'characters-replaced',
    ]);
  });

  it('reads metrics back', () => {
    const metrics = { 'person-1': { degree: 2 } };
    const { xml } = exportGraphml(sampleSnapshot(), { metrics });
    expect(importGraphmlWithMetrics(xml).metrics).toEqual(metrics);
  });

  it('reads files from other tools', () => {
    const restored = importGraphml(`\ufeff<?xml version="1.0"?><?tool x?>
<graphml><!-- an entity here -->
<key id="d0" for="node" attr.name="age" attr.type="int"><default>7</default></key>
<key id="d1" for="node" yfiles.type="nodegraphics"/>
<graph edgedefault="undirected">
<node id="a>b"><data key="d1"><y:ShapeNode><y:NodeLabel>Group</y:NodeLabel></y:ShapeNode></data>
<graph edgedefault="directed"><node id="c"><data key="d0">3</data></node></graph></node >
<edge source="a>b" target="c"/><edge source="a>b" target="c" directed="true"/>
</graph></graphml>`);
    expect(
      restored.nodes.map((node) => [node.id, node.label, node.properties]),
    ).toEqual([
      ['a>b', 'Group', { age: 7 }],
      ['c', 'c', { age: 3 }],
    ]);
    expect(restored.edges.map((edge) => edge.directed).sort()).toEqual([
      false,
      true,
    ]);
  });

  it('accepts the word entity and CDATA but not deep nesting', () => {
    const restored = importGraphml(
      '<graphml><key id="l" for="node" attr.name="label"/><graph><node id="n"><data key="l"><![CDATA[ <an entity > ]]></data></node></graph></graphml>',
    );
    expect(restored.nodes[0]?.label).toBe(' <an entity > ');
    expect(() =>
      importGraphml('<a>'.repeat(100_000) + '</a>'.repeat(100_000)),
    ).toThrow(UnsafeXmlError);
  });
});
