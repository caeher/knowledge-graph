import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  DEFAULT_NODE_TYPE_VOCABULARY,
  KG_CONFIDENCE,
  KG_WEIGHT,
  RemoteJsonLdContextError,
  exportJsonLd,
  importJsonLd,
} from '../src/index.js';
import { sampleSnapshot } from './fixtures.js';

const processor = fileURLToPath(
  new URL('./processors/validate_jsonld.py', import.meta.url),
);

function validateWithPython(document: unknown): {
  readonly ok: boolean;
  readonly expanded?: readonly { readonly [key: string]: unknown }[];
  readonly urls?: readonly string[];
} {
  const result = spawnSync('python', [processor], {
    input: JSON.stringify(document),
    encoding: 'utf8',
    timeout: 15_000,
    windowsHide: true,
  });
  if (result.status !== 0 && result.status !== 2) {
    throw new Error(
      result.stderr || result.stdout || 'python json-ld processor failed',
    );
  }
  return JSON.parse(result.stdout) as {
    readonly ok: boolean;
    readonly expanded?: readonly { readonly [key: string]: unknown }[];
    readonly urls?: readonly string[];
  };
}

describe('JSON-LD serializer', () => {
  it('round-trips a snapshot including parallel relationships', () => {
    const snapshot = sampleSnapshot();
    const document = exportJsonLd(snapshot);
    const restored = importJsonLd(document);
    expect(restored).toEqual(snapshot);
  });

  it('maps node types onto vocabulary IRIs', () => {
    const document = exportJsonLd(sampleSnapshot());
    const ada = document['@graph'].find((node) => node.nodeType === 'person');
    expect(ada?.['@type']).toEqual(
      expect.arrayContaining([DEFAULT_NODE_TYPE_VOCABULARY.person]),
    );
  });

  it('accepts a caller-supplied context object', () => {
    const document = exportJsonLd(sampleSnapshot(), {
      context: { ex: 'https://example.org/vocab#' },
    });
    expect(document['@context']).toMatchObject({
      ex: 'https://example.org/vocab#',
      kg: 'https://knowledge-graph.dev/ns#',
    });
  });

  it('does not download remote contexts by default', () => {
    let fetches = 0;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      fetches += 1;
      throw new Error('network should not be used');
    }) as typeof fetch;
    try {
      expect(() =>
        importJsonLd({
          '@context': 'https://example.com/context.jsonld',
          '@graph': [],
        }),
      ).toThrow(RemoteJsonLdContextError);
      expect(fetches).toBe(0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('loads a remote context only through an explicit documentLoader', () => {
    const snapshot = sampleSnapshot();
    const exported = exportJsonLd(snapshot);
    const restored = importJsonLd(
      {
        '@context': 'https://example.com/context.jsonld',
        '@graph': exported['@graph'],
      },
      {
        fetchRemoteContexts: true,
        documentLoader: () => exported['@context'],
      },
    );
    expect(restored.edges.map((edge) => edge.id).sort()).toEqual([
      'edge-a',
      'edge-b',
    ]);
  });

  it('keeps attributes of two parallel relationships distinct', () => {
    const snapshot = sampleSnapshot();
    const restored = importJsonLd(exportJsonLd(snapshot));
    const first = restored.edges.find((edge) => edge.id === 'edge-a');
    const second = restored.edges.find((edge) => edge.id === 'edge-b');
    expect(first?.weight).toBe(0.4);
    expect(first?.confidence).toBe(0.9);
    expect(first?.properties.note).toBe('first');
    expect(second?.weight).toBe(0.1);
    expect(second?.confidence).toBe(0.2);
    expect(second?.properties.note).toBe('second');
    expect(second?.provenance[0]?.origin).toBe('inferred');
  });

  it('validates exported JSON-LD with an external processor', () => {
    const document = exportJsonLd(sampleSnapshot());
    const report = validateWithPython(document);
    expect(report.ok).toBe(true);
    expect(report.expanded?.length).toBeGreaterThan(0);
    const relationships = (report.expanded ?? []).filter((node) => {
      const kind = node['https://knowledge-graph.dev/ns#kind'];
      return kind === 'relationship';
    });
    expect(relationships).toHaveLength(2);
    const weights = relationships.map((node) => node[KG_WEIGHT]);
    const confidences = relationships.map((node) => node[KG_CONFIDENCE]);
    expect(weights.sort()).toEqual([0.1, 0.4]);
    expect(confidences.sort()).toEqual([0.2, 0.9]);
  });

  it('rejects remote contexts in the external processor', () => {
    const report = validateWithPython({
      '@context': 'https://schema.org/',
      '@graph': [],
    });
    expect(report.ok).toBe(false);
    expect(report.urls?.[0]).toBe('https://schema.org/');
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
