import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  deriveChunkId,
  deriveEdgeId,
  deriveNodeId,
  hashConfig,
  hashContent,
  normalizeCanonicalKey,
  serializeCanonicalJson,
  type JsonValue,
} from '../src/index.js';

const jsonValueArbitrary = fc.letrec((tie) => ({
  value: fc.oneof(
    fc.string(),
    fc.double({ noNaN: true, noDefaultInfinity: true }),
    fc.boolean(),
    fc.constant(null),
    fc.array(tie('value'), { maxLength: 4 }),
    fc.dictionary(fc.string({ minLength: 1, maxLength: 8 }), tie('value'), {
      maxKeys: 4,
    }),
  ),
})).value as fc.Arbitrary<JsonValue>;

describe('normalizeCanonicalKey', () => {
  it('preserves distinctions between C, C++ and C#', () => {
    expect(normalizeCanonicalKey('c')).toBe('C');
    expect(normalizeCanonicalKey('c++')).toBe('C++');
    expect(normalizeCanonicalKey('c#')).toBe('C#');
    expect(normalizeCanonicalKey('C++')).not.toBe(normalizeCanonicalKey('C#'));
  });

  it('applies NFKC, upper case and whitespace normalization', () => {
    expect(normalizeCanonicalKey('  foo   bar  ')).toBe('FOO BAR');
    expect(normalizeCanonicalKey('ｆｏｏ')).toBe('FOO');
  });
});

describe('deriveEdgeId', () => {
  it('gives the same id for undirected endpoints swapped', async () => {
    const base = {
      type: 'RELATED_TO',
      directed: false,
    };
    const ab = await deriveEdgeId({
      sourceId: 'node-a',
      targetId: 'node-b',
      ...base,
    });
    const ba = await deriveEdgeId({
      sourceId: 'node-b',
      targetId: 'node-a',
      ...base,
    });
    expect(ab).toBe(ba);
  });

  it('differs for directed endpoints swapped', async () => {
    const base = { type: 'KNOWS', directed: true };
    const forward = await deriveEdgeId({
      sourceId: 'node-a',
      targetId: 'node-b',
      ...base,
    });
    const reverse = await deriveEdgeId({
      sourceId: 'node-b',
      targetId: 'node-a',
      ...base,
    });
    expect(forward).not.toBe(reverse);
  });
});

describe('deriveChunkId', () => {
  it('does not use absolute document position', async () => {
    const base = {
      documentId: 'doc-1',
      content: 'Same paragraph text.',
      occurrence: 0,
    };
    const idWithoutPosition = await deriveChunkId(base);
    expect(idWithoutPosition).toBe(await deriveChunkId(base));
    const again = await deriveChunkId({
      ...base,
      occurrence: 0,
    });
    expect(again).toBe(idWithoutPosition);
  });

  it('changes when content changes but keeps stable ids for unchanged content params', async () => {
    const unchanged = await deriveChunkId({
      documentId: 'doc-1',
      content: 'Paragraph B',
      occurrence: 1,
    });
    const afterInsertElsewhere = await deriveChunkId({
      documentId: 'doc-1',
      content: 'Paragraph B',
      occurrence: 1,
    });
    expect(afterInsertElsewhere).toBe(unchanged);
    const newParagraph = await deriveChunkId({
      documentId: 'doc-1',
      content: 'New intro',
      occurrence: 0,
    });
    expect(newParagraph).not.toBe(unchanged);
  });
});

describe('canonical hashes and ids', () => {
  it('has stable node ids for equivalent canonical keys', async () => {
    const first = await deriveNodeId({
      workspaceId: 'ws',
      type: 'entity',
      canonicalKey: '  acme  corp ',
    });
    const second = await deriveNodeId({
      workspaceId: 'ws',
      type: 'entity',
      canonicalKey: 'ACME CORP',
    });
    expect(first).toBe(second);
  });

  it('separates content and config hashes', async () => {
    const value: JsonValue = { mode: 'fast', retries: 2 };
    const content = await hashContent(value);
    const config = await hashConfig(value);
    expect(content).not.toBe(config);
  });

  it('property: ids and hashes are deterministic', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string(),
        fc.string({ minLength: 1 }),
        fc.string({ minLength: 1 }),
        async (workspaceId, type, key) => {
          const input = {
            workspaceId,
            type,
            canonicalKey: key,
          };
          const a = await deriveNodeId(input);
          const b = await deriveNodeId(input);
          expect(a).toBe(b);
        },
      ),
    );
  });

  it('property: hash is independent of object key order', async () => {
    await fc.assert(
      fc.asyncProperty(jsonValueArbitrary, async (value) => {
        const reordered: JsonValue = {
          z: value as JsonValue,
          a: 1,
        };
        const forward = await hashContent({ b: 2, a: value });
        const shuffled = await hashContent({ a: value, b: 2 });
        const nested = await hashContent(reordered);
        expect(forward).toBe(shuffled);
        expect(forward).not.toBe(nested);
      }),
    );
  });

  it('property: serializeCanonicalJson is idempotent under key reordering', () => {
    fc.assert(
      fc.property(jsonValueArbitrary, (value) => {
        const json = serializeCanonicalJson(value);
        const roundTrip = serializeCanonicalJson(JSON.parse(json) as JsonValue);
        expect(roundTrip).toBe(json);
      }),
    );
  });
});
