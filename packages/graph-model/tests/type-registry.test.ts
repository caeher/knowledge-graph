import { describe, expect, it } from 'vitest';
import {
  GraphTypeRegistryError,
  createGraphTypeRegistry,
} from '../src/index.js';

describe('createGraphTypeRegistry', () => {
  it('rejects duplicate node registration with a different definition', () => {
    const registry = createGraphTypeRegistry().registerNodeType({
      type: 'language',
    });
    expect(() =>
      registry.registerNodeType({
        type: 'language',
        validateProperties: () => {
          /* different validator */
        },
      }),
    ).toThrow(GraphTypeRegistryError);
    try {
      registry.registerNodeType({
        type: 'language',
        validateProperties: () => {},
      });
    } catch (error) {
      expect(error).toBeInstanceOf(GraphTypeRegistryError);
      expect((error as GraphTypeRegistryError).code).toBe(
        'duplicate_type_registration',
      );
    }
  });

  it('rejects duplicate edge registration with a different definition', () => {
    const registry = createGraphTypeRegistry();
    expect(() =>
      registry.registerEdgeType({
        type: 'REFERENCES',
        directed: false,
      }),
    ).toThrow(GraphTypeRegistryError);
  });

  it('allows idempotent re-registration with the same definition', () => {
    const registry = createGraphTypeRegistry();
    const again = registry.registerNodeType({ type: 'language' });
    const same = again.registerNodeType({ type: 'language' });
    expect(same).toBe(again);
  });

  it('accepts unknown types in open mode by default', () => {
    const registry = createGraphTypeRegistry();
    expect(() => registry.assertValidNode({ type: 'language' })).not.toThrow();
    expect(() =>
      registry.assertValidEdge(
        { type: 'WRITTEN_IN', source: 'a', target: 'b' },
        { resolveNodeType: () => 'document' },
      ),
    ).not.toThrow();
  });

  it('rejects unregistered types in strict mode', () => {
    const registry = createGraphTypeRegistry({ strict: true });
    expect(() => registry.assertValidNode({ type: 'language' })).toThrow(
      GraphTypeRegistryError,
    );
  });

  it('rejects edges whose endpoints are not allowed', () => {
    const registry = createGraphTypeRegistry().registerEdgeType({
      type: 'WRITTEN_IN',
      allowedSourceTypes: ['document'],
      allowedTargetTypes: ['language'],
    });
    expect(() =>
      registry.assertValidEdge(
        { type: 'WRITTEN_IN', source: 'doc-1', target: 'lang-1' },
        {
          resolveNodeType: (id) =>
            id === 'doc-1'
              ? 'person'
              : id === 'lang-1'
                ? 'language'
                : undefined,
        },
      ),
    ).toThrow(/does not allow source node type "person"/);

    expect(() =>
      registry.assertValidEdge(
        { type: 'WRITTEN_IN', source: 'doc-1', target: 'lang-1' },
        {
          resolveNodeType: (id) =>
            id === 'doc-1'
              ? 'document'
              : id === 'lang-1'
                ? 'person'
                : undefined,
        },
      ),
    ).toThrow(/does not allow target node type "person"/);
  });

  it('exposes default directed from edge type definition', () => {
    const registry = createGraphTypeRegistry().registerEdgeType({
      type: 'WRITTEN_IN',
      directed: false,
    });
    expect(registry.resolveEdgeDirected('WRITTEN_IN', undefined)).toBe(false);
    expect(registry.resolveEdgeDirected('WRITTEN_IN', true)).toBe(true);
  });
});
