import type {
  KnowledgeGraphEventMap,
  KnowledgeGraphEventName,
} from '@knowledge-graph/event-system';
import type { EventBus } from '@knowledge-graph/event-system';

export type BufferedGraphEvent = {
  readonly [K in KnowledgeGraphEventName]: {
    readonly type: K;
    readonly payload: KnowledgeGraphEventMap[K];
  };
}[KnowledgeGraphEventName];

/** Encola eventos del grafo hasta confirmar una transacción de almacenamiento. */
export class GraphEventBuffer {
  private buffer: BufferedGraphEvent[] = [];
  private depth = 0;

  enterDeferred(): void {
    this.depth += 1;
  }

  leaveDeferred(): void {
    if (this.depth > 0) {
      this.depth -= 1;
    }
  }

  get isDeferred(): boolean {
    return this.depth > 0;
  }

  emit<K extends KnowledgeGraphEventName>(
    bus: EventBus,
    type: K,
    payload: KnowledgeGraphEventMap[K],
  ): void {
    if (this.isDeferred) {
      this.buffer.push({ type, payload } as BufferedGraphEvent);
      return;
    }
    bus.emit(type, payload);
  }

  drain(bus: EventBus): void {
    const pending = this.buffer;
    this.buffer = [];
    for (const event of pending) {
      bus.emit(event.type, event.payload);
    }
  }

  clear(): void {
    this.buffer = [];
  }
}
