import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

import { UnsafeXmlError, exportGexf, importGexf } from '../src/index.js';
import { sampleSnapshot } from './fixtures.js';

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

  it('emits GEXF that NetworkX can read when the library is installed', () => {
    const { xml } = exportGexf(sampleSnapshot());
    const result = spawnSync(
      'python',
      [
        '-c',
        'import sys\nfrom io import BytesIO\ntry:\n import networkx as nx\nexcept ImportError:\n sys.exit(2)\nG=nx.read_gexf(BytesIO(sys.stdin.buffer.read()))\nprint(len(G.nodes), len(G.edges))',
      ],
      { input: xml, encoding: 'utf8', timeout: 15_000, windowsHide: true },
    );
    if (result.status === 2) {
      expect(xml).toContain('<gexf');
      return;
    }
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('2 2');
  });
});
