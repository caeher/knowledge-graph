import {
  supports,
  type GraphStorageProvider,
} from '@knowledge-graph/contracts';
import type { EventBus } from '@knowledge-graph/event-system';

import type { KnowledgeGraph } from '../knowledge-graph-types.js';
import type { GraphEventBuffer } from './graph-event-buffer.js';

export async function runGraphTransaction<T>(
  graph: KnowledgeGraph,
  storage: GraphStorageProvider,
  events: EventBus,
  eventBuffer: GraphEventBuffer,
  fn: (scopedGraph: KnowledgeGraph) => Promise<T>,
): Promise<T> {
  if (!supports(storage, 'transactions')) {
    return fn(graph);
  }

  const ctx = graph.createProcessingContext();
  const tx = await storage.beginTransaction(undefined, ctx);
  eventBuffer.enterDeferred();
  try {
    const result = await fn(graph);
    await tx.commit();
    eventBuffer.drain(events);
    return result;
  } catch (error) {
    await tx.rollback();
    eventBuffer.clear();
    throw error;
  } finally {
    eventBuffer.leaveDeferred();
  }
}
