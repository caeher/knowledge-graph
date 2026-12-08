import type {
  EventBus,
  KnowledgeGraphEventMap,
  KnowledgeGraphEventName,
} from '@caeher/knowledge-graph-event-system';

type DeferredEffect = () => void | Promise<void>;

/**
 * Efectos (eventos y limpieza de vectores) pendientes de confirmar una transacción.
 * Cada transacción tiene su propio buffer; una anidada entrega los suyos a la externa.
 */
export class GraphEventBuffer {
  private effects: DeferredEffect[] = [];

  emit<K extends KnowledgeGraphEventName>(
    bus: EventBus,
    type: K,
    payload: KnowledgeGraphEventMap[K],
  ): void {
    this.defer(() => {
      bus.emit(type, payload);
    });
  }

  defer(effect: DeferredEffect): void {
    this.effects.push(effect);
  }

  /** Traspasa los efectos a la transacción externa, que decide si se aplican. */
  moveTo(outer: GraphEventBuffer): void {
    outer.effects.push(...this.effects);
    this.effects = [];
  }

  async flush(): Promise<void> {
    const pending = this.effects;
    this.effects = [];
    for (const effect of pending) {
      await effect();
    }
  }
}
