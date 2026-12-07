import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

import { UnsafeXmlError, exportGraphml, importGraphml } from '../src/index.js';
import { sampleSnapshot } from './fixtures.js';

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

  it('emits GraphML that NetworkX can read when the library is installed', () => {
    const { xml } = exportGraphml(sampleSnapshot());
    const result = spawnSync(
      'python',
      [
        '-c',
        'import sys\nfrom io import BytesIO\ntry:\n import networkx as nx\nexcept ImportError:\n sys.exit(2)\nG=nx.read_graphml(BytesIO(sys.stdin.buffer.read()))\nprint(len(G.nodes), len(G.edges))',
      ],
      { input: xml, encoding: 'utf8', timeout: 15_000, windowsHide: true },
    );
    if (result.status === 2) {
      expect(xml).toContain('<graphml');
      return;
    }
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('2 2');
  });
});
