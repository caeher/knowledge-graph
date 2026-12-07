import { describe, expect, it } from 'vitest';

import {
  CooccurrenceCorpus,
  createCooccurrenceRelationshipProvider,
  createRelationshipProvider,
  createRulesRelationshipProvider,
  maxEntitiesForPairBudget,
} from '../src/index.js';

const ctx = {
  signal: new AbortController().signal,
  workspace: { root: 'vault' },
  executionId: 'exec-cooccurrence',
  logger: {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  },
};

function chunk(
  text: string,
  entities: readonly {
    readonly id: string;
    readonly label?: string;
    readonly type?: string;
    readonly properties?: Readonly<Record<string, string>>;
  }[],
  documentId = 'doc',
) {
  return {
    documentId,
    chunkId: `${documentId}:c0`,
    text,
    chunkRange: { start: 0, end: text.length },
    entities,
  };
}

describe('cooccurrence NPMI', () => {
  it('does not let a term present in every document dominate', async () => {
    const corpus = new CooccurrenceCorpus();
    corpus.registerDocument('d1', ['common', 'alpha', 'beta']);
    corpus.registerDocument('d2', ['common', 'gamma']);
    corpus.registerDocument('d3', ['common', 'delta']);
    corpus.registerDocument('d4', ['alpha', 'beta']);

    const provider = createCooccurrenceRelationshipProvider({
      corpus,
      registerInCorpus: false,
      minNpmi: 0,
    });
    const result = await provider.extract(
      chunk('alpha beta common', [
        { id: 'common', label: 'common' },
        { id: 'alpha', label: 'alpha' },
        { id: 'beta', label: 'beta' },
      ]),
      ctx,
    );

    const alphaBeta = result.mentions.find(
      (item) => item.source === 'alpha' && item.target === 'beta',
    );
    const commonAlpha = result.mentions.find(
      (item) =>
        (item.source === 'common' && item.target === 'alpha') ||
        (item.source === 'alpha' && item.target === 'common'),
    );
    expect(alphaBeta).toBeDefined();
    expect(alphaBeta!.weight ?? 0).toBeGreaterThan(commonAlpha?.weight ?? 0);
    expect(corpus.npmi('alpha', 'beta')).toBeGreaterThan(
      corpus.npmi('common', 'alpha'),
    );
  });

  it('caps the number of pairs evaluated in a crowded fragment', async () => {
    const entities = Array.from({ length: 20 }, (_, index) => ({
      id: `e${String(index).padStart(2, '0')}`,
      label: `e${String(index).padStart(2, '0')}`,
    }));
    const text = entities.map((entity) => entity.label).join(' ');
    const provider = createCooccurrenceRelationshipProvider({
      maxPairsPerFragment: 10,
    });
    const result = await provider.extract(chunk(text, entities), ctx);
    expect(result.mentions.length).toBeLessThanOrEqual(10);
    expect(maxEntitiesForPairBudget(10)).toBeLessThan(20);
    expect(
      result.mentions.every((item) => item.type === 'CO_OCCURS_WITH'),
    ).toBe(true);
    expect(result.mentions.every((item) => item.directed === false)).toBe(true);
  });

  it('scopes cooccurrence to a sentence', async () => {
    const provider = createCooccurrenceRelationshipProvider({
      scope: 'sentence',
    });
    const result = await provider.extract(
      chunk('Ada met Bob. Cara left.', [
        { id: 'ada', label: 'Ada' },
        { id: 'bob', label: 'Bob' },
        { id: 'cara', label: 'Cara' },
      ]),
      ctx,
    );
    const pairs = result.mentions.map(
      (item) => `${item.source}:${item.target}`,
    );
    expect(pairs).toContain('ada:bob');
    expect(
      pairs.some((pair) => pair.includes('cara') && pair.includes('ada')),
    ).toBe(false);
  });
});

describe('custom relationship rules', () => {
  it('registers declarative and function rules without changing core', async () => {
    const provider = createRulesRelationshipProvider({
      rules: [
        {
          kind: 'declarative',
          definition: {
            id: 'depends',
            type: 'DEPENDS_ON',
            sourceType: 'module',
            targetType: 'module',
            sourceProperty: { key: 'layer', equals: 'app' },
            targetProperty: { key: 'layer', equals: 'core' },
            confidence: 0.9,
          },
        },
        {
          kind: 'function',
          id: 'written-in',
          apply: (input) => {
            const rust = input.entities?.find((entity) => entity.id === 'rust');
            const lib = input.entities?.find((entity) => entity.id === 'lib');
            if (rust === undefined || lib === undefined) {
              return [];
            }
            return [
              {
                source: lib.id,
                target: rust.id,
                type: 'WRITTEN_IN',
                confidence: 0.8,
                origin: 'extracted',
                provider: 'rules-relationships',
                method: 'rules',
                documentId: input.documentId,
                chunkId: input.chunkId,
              },
            ];
          },
        },
      ],
    });

    const result = await provider.extract(
      chunk('app depends on core in rust', [
        { id: 'app', type: 'module', properties: { layer: 'app' } },
        { id: 'core', type: 'module', properties: { layer: 'core' } },
        { id: 'lib', type: 'module' },
        { id: 'rust', type: 'technology' },
      ]),
      ctx,
    );

    expect(
      result.mentions.some(
        (item) =>
          item.type === 'DEPENDS_ON' &&
          item.source === 'app' &&
          item.target === 'core' &&
          item.method === 'rules' &&
          item.provider === 'rules-relationships',
      ),
    ).toBe(true);
    expect(
      result.mentions.some(
        (item) => item.type === 'WRITTEN_IN' && item.method === 'rules',
      ),
    ).toBe(true);
  });

  it('extracts typed pairs from a text pattern with provenance', async () => {
    const provider = createRulesRelationshipProvider({
      rules: [
        {
          kind: 'declarative',
          definition: {
            id: 'uses',
            type: 'USES',
            pattern: String.raw`(\w+) uses (\w+)`,
            sourceCapture: 1,
            targetCapture: 2,
          },
        },
      ],
    });
    const result = await provider.extract(
      chunk('Nova uses Graph', [
        { id: 'Nova', label: 'Nova', type: 'organization' },
        { id: 'Graph', label: 'Graph', type: 'technology' },
      ]),
      ctx,
    );
    expect(result.mentions).toHaveLength(1);
    expect(result.mentions[0]).toMatchObject({
      source: 'Nova',
      target: 'Graph',
      type: 'USES',
      method: 'rules',
      origin: 'extracted',
    });
  });

  it('createRelationshipProvider wires cooccurrence and rules', () => {
    const provider = createRelationshipProvider({
      cooccurrence: { maxPairsPerFragment: 4 },
      rules: { rules: [] },
    });
    expect(provider.capabilities).toEqual(
      expect.arrayContaining(['pattern', 'rules', 'composite']),
    );
  });
});

describe('pair budget helper', () => {
  it('stays within the requested pair cap', () => {
    expect(maxEntitiesForPairBudget(10)).toBe(5);
    expect(maxEntitiesForPairBudget(1)).toBe(2);
  });
});

describe('cooccurrence scopes', () => {
  const entity = (id: string) => ({ id, label: id });

  it('gives no association to terms present in the whole corpus', () => {
    const corpus = new CooccurrenceCorpus();
    corpus.registerDocument('d1', ['a', 'b']);
    corpus.registerDocument('d2', ['a', 'b']);
    expect(corpus.npmi('a', 'b')).toBe(0);
  });

  it('pairs entities of different chunks in document scope', async () => {
    const provider = createCooccurrenceRelationshipProvider({
      scope: 'document',
    });
    const first = { ...chunk('a', [entity('a')]), chunkId: 'c1' };
    const second = { ...chunk('b', [entity('b')]), chunkId: 'c2' };
    await provider.prepare?.([first, second], ctx);
    const result = await provider.extract(first, ctx);
    expect(result.mentions).toMatchObject([{ source: 'a', target: 'b' }]);
  });

  it('does not pair neighbours that are outside each other window', async () => {
    const provider = createCooccurrenceRelationshipProvider({
      scope: 'window',
      windowTokens: 3,
    });
    const result = await provider.extract(
      chunk('a x b x c', ['a', 'b', 'c'].map(entity)),
      ctx,
    );
    expect(
      result.mentions.map((item) => `${item.source}${item.target}`),
    ).toEqual(['ab', 'bc']);
  });
});
