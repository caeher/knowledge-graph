import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  KG_CONFIDENCE,
  KG_WEIGHT,
  exportRdf,
  importRdf,
} from '../src/index.js';
import { sampleSnapshot } from './fixtures.js';

const processor = fileURLToPath(
  new URL('./processors/validate_rdf.py', import.meta.url),
);

function validateWithPython(
  format: 'turtle' | 'nquads',
  body: string,
): {
  readonly ok: boolean;
  readonly count: number;
  readonly quads: readonly {
    readonly subject: string;
    readonly predicate: string;
    readonly object: { readonly value: string };
    readonly graph?: string;
  }[];
} {
  const result = spawnSync('python', [processor, format], {
    input: body,
    encoding: 'utf8',
    timeout: 15_000,
    windowsHide: true,
  });
  if (result.status !== 0) {
    throw new Error(
      result.stderr || result.stdout || 'python rdf processor failed',
    );
  }
  return JSON.parse(result.stdout) as {
    readonly ok: boolean;
    readonly count: number;
    readonly quads: readonly {
      readonly subject: string;
      readonly predicate: string;
      readonly object: { readonly value: string };
      readonly graph?: string;
    }[];
  };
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

  it('validates Turtle with an external processor', () => {
    const turtle = exportRdf(sampleSnapshot(), { format: 'turtle' });
    const report = validateWithPython('turtle', turtle);
    expect(report.ok).toBe(true);
    expect(report.count).toBeGreaterThan(0);
    const weights = report.quads
      .filter((quad) => quad.predicate === KG_WEIGHT)
      .map((quad) => Number(quad.object.value));
    const confidences = report.quads.filter(
      (quad) =>
        quad.predicate === KG_CONFIDENCE &&
        /\/edge\/edge-[^/]+$/.test(quad.subject),
    );
    expect(weights).toEqual(expect.arrayContaining([0.1, 0.4, 2]));
    expect(confidences.map((quad) => Number(quad.object.value)).sort()).toEqual(
      [0.2, 0.9],
    );
    const edgeSubjects = new Set(
      report.quads
        .filter((quad) => quad.subject.includes('/edge/edge-'))
        .map((quad) => quad.subject.split('/provenance/')[0]),
    );
    expect(edgeSubjects.size).toBe(2);
  });

  it('validates N-Quads with an external processor and named provenance graphs', () => {
    const nquads = exportRdf(sampleSnapshot(), { format: 'nquads' });
    const report = validateWithPython('nquads', nquads);
    expect(report.ok).toBe(true);
    const provenanceGraphs = new Set(
      report.quads
        .filter((quad) => quad.graph?.includes('/provenance/'))
        .map((quad) => quad.graph),
    );
    expect(provenanceGraphs.size).toBeGreaterThanOrEqual(2);
  });

  it('does not add runtime dependencies beyond graph-model', () => {
    const manifest = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { readonly dependencies?: Readonly<Record<string, string>> };
    expect(manifest.dependencies).toEqual({
      '@knowledge-graph/graph-model': 'workspace:*',
    });
  });
});
