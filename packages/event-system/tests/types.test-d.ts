import type { GraphNode } from '@caeher/knowledge-graph-contracts';
import { expectTypeOf, test } from 'vitest';

import {
  KNOWLEDGE_GRAPH_ALL_EVENTS,
  createEventBus,
  type KnowledgeGraphEventMap,
  type KnowledgeGraphEventName,
} from '../src/index.js';

declare module '../src/event-map.js' {
  interface KnowledgeGraphEventMapAugmentation {
    readonly 'demo:ping': { readonly nonce: number };
  }
}

test('each known event exposes a typed payload', () => {
  expectTypeOf<
    KnowledgeGraphEventMap['node:created']['node']
  >().toEqualTypeOf<GraphNode>();
  expectTypeOf<KnowledgeGraphEventMap['demo:ping']>().toEqualTypeOf<{
    readonly nonce: number;
  }>();
  expectTypeOf<'node:created'>().toMatchTypeOf<KnowledgeGraphEventName>();
});

test('custom events merge into the bus emit contract', () => {
  const bus = createEventBus();
  bus.on('demo:ping', (payload) => {
    expectTypeOf(payload.nonce).toEqualTypeOf<number>();
  });
  bus.emit('demo:ping', { nonce: 1 });
});

test('wildcard token is a literal star', () => {
  expectTypeOf(KNOWLEDGE_GRAPH_ALL_EVENTS).toEqualTypeOf<'*'>();
});
