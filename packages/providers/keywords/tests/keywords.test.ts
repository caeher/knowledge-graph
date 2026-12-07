import { describe, expect, it } from 'vitest';

import {
  canonicalizeTerm,
  createKeywordProvider,
  extractKeywords,
  TfidfCorpus,
} from '../src/index.js';

const noopLogger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

const ctx = {
  signal: AbortSignal.timeout(60_000),
  workspace: { root: process.cwd() },
  executionId: 'test-keywords',
  logger: noopLogger,
};

describe('canonicalizeTerm', () => {
  it('agrupa mayúsculas, acentos y plural simple', () => {
    expect(canonicalizeTerm('Gráficos', 'es')).toBe(
      canonicalizeTerm('grafico', 'es'),
    );
    expect(canonicalizeTerm('KNOWLEDGE', 'en')).toBe(
      canonicalizeTerm('knowledges', 'en'),
    );
  });
});

describe('YAKE extraction', () => {
  it('extrae keywords acotadas en español', async () => {
    const provider = createKeywordProvider({ defaultMethod: 'yake' });
    const source =
      'Los grafos de conocimiento modelan entidades y relaciones. ' +
      'Un grafo de conocimiento conecta documentos con conceptos relevantes.';
    const result = await provider.extract(
      { documentId: 'es-doc', source, language: 'es' },
      ctx,
      { maxKeywords: 12, minScore: 0 },
    );
    expect(result.keywords.length).toBeLessThanOrEqual(12);
    expect(result.keywords.length).toBeGreaterThan(0);
    for (const keyword of result.keywords) {
      expect(keyword.score).toBeGreaterThanOrEqual(0);
      expect(keyword.score).toBeLessThanOrEqual(1);
      expect(keyword.appearances.length).toBeGreaterThan(0);
      for (const appearance of keyword.appearances) {
        expect(source.slice(appearance.range.start, appearance.range.end)).toBe(
          appearance.surface,
        );
      }
    }
    const joined = result.keywords.map((k) => k.canonical).join(' ');
    expect(joined).toMatch(/grafo|conocimiento|entidad/);
  });

  it('extrae keywords en inglés sin corpus', async () => {
    const corpus = new TfidfCorpus();
    const result = extractKeywords(
      {
        documentId: 'en-doc',
        source:
          'Knowledge graphs connect entities and relationships across documents. ' +
          'Graph databases power modern knowledge discovery pipelines.',
        language: 'en',
      },
      { corpus, defaultMethod: 'yake' },
      { maxKeywords: 10, minScore: 0, method: 'yake' },
    );
    expect(result.method).toBe('yake');
    expect(result.keywords.length).toBeLessThanOrEqual(10);
    const joined = result.keywords.map((k) => k.canonical).join(' ');
    expect(joined).toMatch(/knowledge|graph|entit/);
  });
});

describe('TF-IDF corpus incremental', () => {
  it('actualiza frecuencias al eliminar sin reindexar', () => {
    const corpus = new TfidfCorpus();
    const alpha =
      'machine learning models learn patterns from data and features';
    const beta = 'graph databases store nodes edges properties efficiently';
    corpus.addDocument('alpha', alpha, 'en', 3);
    corpus.addDocument('beta', beta, 'en', 3);

    const dfBefore = corpus.getDocumentFrequency('machine');
    expect(dfBefore).toBe(1);

    expect(corpus.removeDocument('alpha')).toBe(true);
    expect(corpus.getDocumentFrequency('machine')).toBe(0);
    expect(corpus.size).toBe(1);

    const score = corpus.scoreTerm('beta', 'graph');
    expect(score).toBeGreaterThan(0);
    expect(corpus.scoreTerm('beta', 'machine')).toBe(0);
  });

  it('prioriza términos distintivos entre documentos', async () => {
    const provider = createKeywordProvider({ defaultMethod: 'tf-idf' });
    const docA =
      'terraform infrastructure modules provision cloud resources with variables';
    const docB =
      'graphql resolvers fetch schema types for api clients in federation';

    provider.registerDocument('a', docA, 'en');
    provider.registerDocument('b', docB, 'en');

    const resultA = await provider.extract(
      { documentId: 'a', source: docA, language: 'en' },
      ctx,
      {
        method: 'tf-idf',
        registerInCorpus: false,
        maxKeywords: 8,
        minScore: 0,
      },
    );
    const topA = resultA.keywords.map((k) => k.canonical).join(' ');
    expect(topA).toMatch(/terraform|infrastructure|provision/);

    provider.unregisterDocument('b');
    expect(provider.corpus.getDocumentFrequency('graphql')).toBe(0);
  });
});

describe('KeywordProvider contract', () => {
  it('nunca excede maxKeywords', async () => {
    const provider = createKeywordProvider();
    const longText = Array.from({ length: 40 }, (_, index) => `term${index}`)
      .join(' ')
      .repeat(3);
    const result = await provider.extract(
      { documentId: 'bounded', source: longText, language: 'en' },
      ctx,
      { maxKeywords: 5, minScore: 0, method: 'yake' },
    );
    expect(result.keywords.length).toBeLessThanOrEqual(5);
  });
});

describe('calidad de la extracción', () => {
  const extract = (source: string, language: string, options = {}) =>
    extractKeywords(
      { documentId: 'd', source, language },
      { corpus: new TfidfCorpus(), defaultMethod: 'yake' },
      options,
    ).keywords.map((keyword) => keyword.canonical);

  it('YAKE antepone los términos centrales a los incidentales', () => {
    const terms = extract(
      'Kubernetes schedules containers. A Kubernetes cluster runs many containers. ' +
        'Operators extend Kubernetes. Yesterday somebody drank coffee near a window.',
      'en',
      { maxNgram: 1, minScore: 0 },
    );
    expect(terms[0]).toBe('kubernete');
    expect(terms.indexOf('container')).toBeLessThan(terms.indexOf('window'));
    expect(terms.indexOf('container')).toBeLessThan(terms.indexOf('coffee'));
  });

  it.each(['yake', 'tf-idf'])(
    '%s no cruza oraciones ni bordes vacíos',
    (method) => {
      const terms = extract(
        'This is the graph. Databases, 2024 and this model of data were there.',
        'en',
        { method, minScore: 0, maxKeywords: 100 },
      );
      expect(terms).toContain('model of data');
      expect(terms).not.toContain('thi');
      expect(terms).not.toContain('2024');
      expect(terms).not.toContain('graph database');
      for (const term of terms) {
        expect(term).not.toMatch(
          /^(the|thi|of|and|is)\b|\b(the|thi|of|and|is)$/,
        );
      }
    },
  );

  it('agrupa plurales en español y respeta stopwords con acento', () => {
    for (const [plural, singular] of [
      ['relaciones', 'relación'],
      ['entidades', 'entidad'],
      ['nombres', 'nombre'],
      ['clases', 'clase'],
      ['árboles', 'árbol'],
      ['veces', 'vez'],
    ] as const) {
      expect(canonicalizeTerm(plural, 'es')).toBe(
        canonicalizeTerm(singular, 'es'),
      );
    }
    expect(
      extract('También está el nodo.', 'es', {
        minScore: 0,
        stopwordsByLanguage: { es: ['nodos'] },
      }),
    ).toEqual([]);
  });

  it('TF-IDF funciona con el primer documento y acota el resultado', () => {
    expect(
      extract('graph databases store nodes', 'en', { method: 'tf-idf' }).length,
    ).toBeGreaterThan(0);
    expect(() => extract('x', 'en', { maxKeywords: Infinity })).toThrow();
  });
});
