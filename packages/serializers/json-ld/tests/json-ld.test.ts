import { readFileSync } from 'node:fs';

import type {
  GraphSnapshot,
  JsonObject,
} from '@caeher/knowledge-graph-graph-model';
import jsonld from 'jsonld';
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

/** Cualquier intento de descargar un contexto hace fallar la prueba. */
const offline = {
  documentLoader: (url: string): Promise<never> =>
    Promise.reject(new Error(`Unexpected download: ${url}`)),
};

/** En RDF el orden de recursos y miembros no significa nada. */
const unordered = (snapshot: GraphSnapshot): GraphSnapshot => ({
  ...snapshot,
  nodes: [...snapshot.nodes].sort((a, b) => (a.id < b.id ? -1 : 1)),
  communities: snapshot.communities.map((community) => ({
    ...community,
    memberNodeIds: [...community.memberNodeIds].sort(),
  })),
});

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

  it('is valid for an external processor, which can also rewrite it', async () => {
    const snapshot = sampleSnapshot();
    const document = exportJsonLd(snapshot) as jsonld.JsonLdDocument;
    const expanded = await jsonld.expand(document, offline);
    const weights = expanded
      .filter((node) => node['@id']?.includes('/edge/'))
      .map((node) => (node[KG_WEIGHT] as [{ '@value': number }])[0]['@value']);
    expect(weights).toEqual([0.4, 0.1]);

    const nquads = await jsonld.toRDF(document, {
      ...offline,
      format: 'application/n-quads',
    });
    expect(nquads).toContain(`<${KG_CONFIDENCE}> "9.0E-1"`);

    const flattened = await jsonld.flatten(document, undefined, offline);
    const fromRdf = await jsonld.fromRDF(nquads, {
      format: 'application/n-quads',
    });
    const compacted = await jsonld.compact(
      document,
      { x: 'https://knowledge-graph.dev/ns#' },
      offline,
    );
    for (const rewritten of [expanded, flattened, fromRdf, compacted]) {
      const restored = importJsonLd(JSON.stringify(rewritten));
      expect(unordered(restored)).toEqual(unordered(snapshot));
    }
  });

  it('keeps the model when the context maps terms elsewhere', () => {
    const snapshot = sampleSnapshot();
    const document = exportJsonLd(snapshot, {
      context: { label: 'rdfs:label', weight: 'ex:w', ex: 'https://e.org/' },
      baseIri: 'https://e.org/data/',
    });
    expect(importJsonLd(document)).toEqual(snapshot);
  });

  it('resolves references and keeps foreign identifiers whole', () => {
    const snapshot = importJsonLd({
      '@context': {
        '@base': 'https://e.org/',
        '@vocab': 'https://knowledge-graph.dev/ns#',
        source: { '@id': 'ex:source', '@type': '@id' },
        target: { '@id': 'ex:target', '@type': '@id' },
        ex: 'https://knowledge-graph.dev/ns#',
      },
      '@graph': [
        { '@id': 'a/x', '@type': 'Node', nodeType: 'constructor', label: 'a' },
        { '@id': 'b/x', '@type': 'Node', nodeType: 't', label: 'b' },
        {
          '@id': 'urn:r:1',
          '@type': 'Relationship',
          relationshipType: 'R',
          source: 'a/x',
          target: 'https://e.org/b/x',
        },
      ],
    });
    expect(snapshot.edges[0]).toMatchObject({
      id: 'urn:r:1',
      source: 'https://e.org/a/x',
      target: 'https://e.org/b/x',
    });
    const node = exportJsonLd(snapshot)['@graph'].find(
      (item) => item.nodeType === 'constructor',
    );
    expect(node?.['@type']).toHaveLength(2);
  });

  it('unwraps published contexts and rejects cyclic ones', () => {
    const exported = exportJsonLd(sampleSnapshot());
    const url = 'https://e.org/context.jsonld';
    const source = { ...exported, '@context': url };
    expect(
      importJsonLd(source, {
        fetchRemoteContexts: true,
        documentLoader: () => ({
          '@context': exported['@context'] as JsonObject,
        }),
      }),
    ).toEqual(sampleSnapshot());
    expect(() =>
      importJsonLd(source, {
        fetchRemoteContexts: true,
        documentLoader: () => [url],
      }),
    ).toThrow('includes itself');
  });

  it('does not depend on the RDF adapter', () => {
    const manifest = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { readonly dependencies?: Readonly<Record<string, string>> };
    expect(manifest.dependencies).toEqual({
      '@caeher/knowledge-graph-graph-model': 'workspace:*',
    });
  });
});
