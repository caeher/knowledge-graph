import type {
  DeriveChunkIdInput,
  DeriveEdgeIdInput,
  DeriveNodeIdInput,
  EdgeInput,
  GraphNode,
  InferRegistryEdgeTypes,
  InferRegistryNodeTypes,
  NodeInput,
  PredefinedEdgeType,
  PredefinedNodeType,
} from '../src/index.js';
import { createGraphTypeRegistry } from '../src/index.js';
import { expectTypeOf, test } from 'vitest';

test('NodeInput keeps required identity fields only', () => {
  const minimal = {
    id: 'n1',
    type: 'entity',
    label: 'Example',
  } satisfies NodeInput;
  expectTypeOf(minimal.id).toEqualTypeOf<string>();
  expectTypeOf(minimal).not.toHaveProperty('weight');
});

test('EdgeInput optional weight and confidence stay independent', () => {
  const edgeInput = {
    id: 'e1',
    source: 'a',
    target: 'b',
    type: 'rel',
    weight: 0.1,
    confidence: 0.9,
  } satisfies EdgeInput;
  expectTypeOf(edgeInput.weight).toEqualTypeOf<number>();
  expectTypeOf(edgeInput.confidence).toEqualTypeOf<number>();
});

test('GraphNode timestamps are ISO strings, not Date', () => {
  expectTypeOf<GraphNode['createdAt']>().toEqualTypeOf<string>();
  expectTypeOf<GraphNode['updatedAt']>().toEqualTypeOf<string>();
  expectTypeOf<GraphNode>().not.toEqualTypeOf<{ createdAt: Date }>();
});

test('identity inputs expose stable derivation contracts', () => {
  const nodeInput = {
    workspaceId: 'ws',
    type: 'entity',
    canonicalKey: 'Acme',
  } satisfies DeriveNodeIdInput;
  expectTypeOf(nodeInput.workspaceId).toEqualTypeOf<string>();

  const edgeInput = {
    sourceId: 'a',
    targetId: 'b',
    type: 'KNOWS',
    directed: false,
    discriminator: 'mention-1',
  } satisfies DeriveEdgeIdInput;
  expectTypeOf(edgeInput.discriminator).toEqualTypeOf<string>();

  const chunkInput = {
    documentId: 'doc',
    content: 'text',
    occurrence: 0,
  } satisfies DeriveChunkIdInput;
  expectTypeOf(chunkInput.occurrence).toEqualTypeOf<number>();
});

test('registry preserves predefined types and extends with custom ones', () => {
  const registry = createGraphTypeRegistry()
    .registerNodeType({ type: 'language' })
    .registerEdgeType({ type: 'WRITTEN_IN' });

  type NodeTypes = InferRegistryNodeTypes<typeof registry>;
  type EdgeTypes = InferRegistryEdgeTypes<typeof registry>;

  expectTypeOf<NodeTypes>().toEqualTypeOf<PredefinedNodeType | 'language'>();
  expectTypeOf<EdgeTypes>().toEqualTypeOf<PredefinedEdgeType | 'WRITTEN_IN'>();
  expectTypeOf(registry).not.toBeAny();
});
