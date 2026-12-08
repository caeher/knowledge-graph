import { describe, expect, it } from 'vitest';
import { normalizeGraphSnapshotInput } from '@caeher/knowledge-graph-graph-model';

import {
  encodeCsvField,
  exportCsv,
  importCsv,
  importCsvWithMetrics,
  isFormulaLike,
  parseCsv,
} from '../src/index.js';
import { sampleSnapshot } from './fixtures.js';

describe('CSV serializer', () => {
  it('round-trips nodes, edges, communities and provenance', () => {
    const snapshot = sampleSnapshot();
    const exported = exportCsv(snapshot, {
      metrics: { 'person-1': { degree: 2 } },
    });
    expect(exported.report.losses).toEqual([]);
    expect(exported.nodesCsv.split('\n')[0]).toContain('Id');
    expect(exported.edgesCsv.split('\n')[0]).toContain('Source');
    const restored = importCsv({
      nodesCsv: exported.nodesCsv,
      edgesCsv: exported.edgesCsv,
      communitiesCsv: exported.communitiesCsv,
      metadataJson: exported.metadataJson,
    });
    expect(restored).toEqual(snapshot);
  });

  it('maps custom columns for spreadsheet tools', () => {
    const snapshot = sampleSnapshot();
    const exported = exportCsv(snapshot, {
      columns: {
        nodes: { id: 'node_id', label: 'name' },
        edges: { source: 'from', target: 'to' },
      },
    });
    expect(exported.nodesCsv.startsWith('node_id,name,')).toBe(true);
    expect(exported.edgesCsv).toContain('from,to');
    const restored = importCsv({
      nodesCsv: exported.nodesCsv,
      edgesCsv: exported.edgesCsv,
      communitiesCsv: exported.communitiesCsv,
      metadataJson: exported.metadataJson,
      columns: {
        nodes: { id: 'node_id', label: 'name' },
        edges: { source: 'from', target: 'to' },
      },
    });
    expect(restored.nodes.map((node) => node.id)).toEqual(
      snapshot.nodes.map((node) => node.id),
    );
  });

  it('neutralizes spreadsheet formulas on export and restores them on import', () => {
    const snapshot = normalizeGraphSnapshotInput({
      nodes: [
        {
          id: 'n1',
          type: 'entity',
          label: "=CMD|'/c calc'!A0",
        },
      ],
      edges: [],
    });
    expect(isFormulaLike(snapshot.nodes[0]!.label)).toBe(true);
    const exported = exportCsv(snapshot);
    expect(exported.nodesCsv).toContain("'" + snapshot.nodes[0]!.label);
    expect(encodeCsvField('+2+2')).toBe("'+2+2");
    const restored = importCsv({
      nodesCsv: exported.nodesCsv,
      edgesCsv: exported.edgesCsv,
      communitiesCsv: exported.communitiesCsv,
      metadataJson: exported.metadataJson,
    });
    expect(restored.nodes[0]?.label).toBe(snapshot.nodes[0]?.label);
  });

  it('reports omitted provenance and communities', () => {
    const { report } = exportCsv(sampleSnapshot(), {
      includeCommunities: false,
      includeProvenance: false,
    });
    expect(report.losses.map((loss) => loss.code).sort()).toEqual([
      'communities-omitted',
      'provenance-omitted',
    ]);
  });

  it('restores texts that already started with a quote', () => {
    for (const text of ["'=x", "''=x", "'x", ' =1', '-5', '=1', "'-5", '\n']) {
      expect(parseCsv(encodeCsvField(text))).toEqual([[text]]);
    }
    expect(encodeCsvField('-0.5')).toBe('-0.5');
    expect(encodeCsvField(' =1')).toBe("' =1");
  });

  it('reads metrics and reports empty texts', () => {
    const metrics = { 'person-1': { degree: -2 } };
    const snapshot = sampleSnapshot();
    const exported = exportCsv(snapshot, { metrics });
    expect(importCsvWithMetrics(exported).metrics).toEqual(metrics);
    const nodes = snapshot.nodes.map((node) => ({ ...node, content: '' }));
    expect(
      exportCsv({ ...snapshot, nodes }).report.losses.map((loss) => loss.code),
    ).toEqual(['empty-text']);
  });

  it('reads spreadsheets and Gephi tables', () => {
    const snapshot = importCsv({
      nodesCsv:
        '\ufeffId,Label,City,Aliases\r\na,A,Lima,plain\r\nb,B,,\r\n,,,\r\n',
      edgesCsv: 'Source,Target,Type\na,b,Undirected\na,b,Directed',
    });
    expect(snapshot.nodes.map((node) => node.properties)).toEqual([
      { City: 'Lima', aliases: 'plain' },
      {},
    ]);
    expect(snapshot.edges.map((edge) => edge.directed).sort()).toEqual([
      false,
      true,
    ]);
    const legacy = importCsv({
      nodesCsv: 'Id\na\nb',
      edgesCsv: 'Id,Source,Target,Type,Directed\n1,a,b,KNOWS,FALSE',
    });
    expect(legacy.edges[0]).toMatchObject({ type: 'KNOWS', directed: false });
    expect(legacy.edges[0]?.properties).toEqual({});
  });
});
