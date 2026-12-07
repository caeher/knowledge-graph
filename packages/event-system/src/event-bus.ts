import type {
  BatchedEventEnvelope,
  KnowledgeGraphEventMap,
  KnowledgeGraphEventName,
  KnowledgeGraphWildcardEventName,
} from './event-map.js';
import {
  KNOWLEDGE_GRAPH_ALL_EVENTS,
  type KnowledgeGraphEventEnvelope,
} from './event-map.js';

export type UnsubscribeFn = () => void;

export interface SubscribeOptions {
  readonly signal?: AbortSignal | undefined;
}

type EventListener<K extends KnowledgeGraphEventName> = (
  payload: KnowledgeGraphEventMap[K],
) => void;

type WildcardListener = (event: KnowledgeGraphEventEnvelope) => void;

interface ListenerRecord<K extends KnowledgeGraphEventName> {
  readonly listener: EventListener<K>;
  readonly once: boolean;
  active: boolean;
}

interface WildcardListenerRecord {
  readonly listener: WildcardListener;
  readonly once: boolean;
  active: boolean;
}

export interface EventBus {
  readonly batching: boolean;
  on<K extends KnowledgeGraphEventName>(
    event: K,
    listener: EventListener<K>,
    options?: SubscribeOptions,
  ): UnsubscribeFn;
  on(
    event: KnowledgeGraphWildcardEventName,
    listener: WildcardListener,
    options?: SubscribeOptions,
  ): UnsubscribeFn;
  once<K extends KnowledgeGraphEventName>(
    event: K,
    listener: EventListener<K>,
    options?: SubscribeOptions,
  ): UnsubscribeFn;
  once(
    event: KnowledgeGraphWildcardEventName,
    listener: WildcardListener,
    options?: SubscribeOptions,
  ): UnsubscribeFn;
  off<K extends KnowledgeGraphEventName>(
    event: K,
    listener: EventListener<K>,
  ): void;
  off(event: KnowledgeGraphWildcardEventName, listener: WildcardListener): void;
  emit<K extends KnowledgeGraphEventName>(
    event: K,
    payload: KnowledgeGraphEventMap[K],
  ): void;
  /**
   * Agrupa emisiones para emitir un único `batch:completed` al finalizar,
   * evitando notificaciones individuales por cada cambio.
   */
  batch<T>(scope: (bus: EventBus) => T): T;
}

function subscribe<K extends KnowledgeGraphEventName>(
  target: Map<
    KnowledgeGraphEventName,
    Set<ListenerRecord<KnowledgeGraphEventName>>
  >,
  wildcard: Set<WildcardListenerRecord>,
  event: K | KnowledgeGraphWildcardEventName,
  listener: EventListener<K> | WildcardListener,
  once: boolean,
  options: SubscribeOptions | undefined,
): UnsubscribeFn {
  const record: WildcardListenerRecord | ListenerRecord<K> =
    event === KNOWLEDGE_GRAPH_ALL_EVENTS
      ? {
          listener: listener as WildcardListener,
          once,
          active: true,
        }
      : {
          listener: listener as EventListener<K>,
          once,
          active: true,
        };

  if (event === KNOWLEDGE_GRAPH_ALL_EVENTS) {
    wildcard.add(record as WildcardListenerRecord);
  } else {
    let bucket = target.get(event);
    if (!bucket) {
      bucket = new Set();
      target.set(event, bucket);
    }
    bucket.add(record as ListenerRecord<KnowledgeGraphEventName>);
  }

  const unsubscribe = (): void => {
    if (!record.active) {
      return;
    }
    record.active = false;
    if (event === KNOWLEDGE_GRAPH_ALL_EVENTS) {
      wildcard.delete(record as WildcardListenerRecord);
      return;
    }
    const bucket = target.get(event);
    bucket?.delete(record as ListenerRecord<KnowledgeGraphEventName>);
  };

  const signal = options?.signal;
  if (signal !== undefined) {
    if (signal.aborted) {
      unsubscribe();
      return unsubscribe;
    }
    signal.addEventListener('abort', unsubscribe, { once: true });
    return () => {
      signal.removeEventListener('abort', unsubscribe);
      unsubscribe();
    };
  }

  return unsubscribe;
}

/**
 * Un listener defectuoso, síncrono o asíncrono, no debe interrumpir al resto ni
 * al emisor. Los `once` se desactivan antes de llamar para soportar reentrada.
 */
function invokeIsolated(
  record: { readonly once: boolean; active: boolean },
  call: () => unknown,
): void {
  if (record.once) {
    record.active = false;
  }
  try {
    const result = call();
    if (result instanceof Promise) {
      result.catch(() => undefined);
    }
  } catch {
    // Aislamiento de errores entre listeners.
  }
}

function dispatchListeners<K extends KnowledgeGraphEventName>(
  records: readonly ListenerRecord<KnowledgeGraphEventName>[] | undefined,
  payload: KnowledgeGraphEventMap[K],
): void {
  if (!records || records.length === 0) {
    return;
  }
  for (const record of records) {
    if (!record.active) {
      continue;
    }
    invokeIsolated(record, () =>
      (record.listener as EventListener<K>)(payload),
    );
  }
}

function dispatchWildcard(
  records: readonly WildcardListenerRecord[] | undefined,
  envelope: KnowledgeGraphEventEnvelope,
): void {
  if (!records || records.length === 0) {
    return;
  }
  for (const record of records) {
    if (!record.active) {
      continue;
    }
    invokeIsolated(record, () => record.listener(envelope));
  }
}

class KnowledgeGraphEventBus implements EventBus {
  private readonly listeners = new Map<
    KnowledgeGraphEventName,
    Set<ListenerRecord<KnowledgeGraphEventName>>
  >();

  private readonly wildcardListeners = new Set<WildcardListenerRecord>();

  private batchDepth = 0;

  private batchQueue: BatchedEventEnvelope[] = [];

  private batchCounter = 0;

  get batching(): boolean {
    return this.batchDepth > 0;
  }

  on<K extends KnowledgeGraphEventName>(
    event: K,
    listener: EventListener<K>,
    options?: SubscribeOptions,
  ): UnsubscribeFn;
  on(
    event: KnowledgeGraphWildcardEventName,
    listener: WildcardListener,
    options?: SubscribeOptions,
  ): UnsubscribeFn;
  on(
    event: KnowledgeGraphEventName | KnowledgeGraphWildcardEventName,
    listener: EventListener<KnowledgeGraphEventName> | WildcardListener,
    options?: SubscribeOptions,
  ): UnsubscribeFn {
    if (event === KNOWLEDGE_GRAPH_ALL_EVENTS) {
      return subscribe(
        this.listeners,
        this.wildcardListeners,
        event,
        listener as WildcardListener,
        false,
        options,
      );
    }
    return subscribe(
      this.listeners,
      this.wildcardListeners,
      event,
      listener as EventListener<typeof event>,
      false,
      options,
    );
  }

  once<K extends KnowledgeGraphEventName>(
    event: K,
    listener: EventListener<K>,
    options?: SubscribeOptions,
  ): UnsubscribeFn;
  once(
    event: KnowledgeGraphWildcardEventName,
    listener: WildcardListener,
    options?: SubscribeOptions,
  ): UnsubscribeFn;
  once(
    event: KnowledgeGraphEventName | KnowledgeGraphWildcardEventName,
    listener: EventListener<KnowledgeGraphEventName> | WildcardListener,
    options?: SubscribeOptions,
  ): UnsubscribeFn {
    if (event === KNOWLEDGE_GRAPH_ALL_EVENTS) {
      return subscribe(
        this.listeners,
        this.wildcardListeners,
        event,
        listener as WildcardListener,
        true,
        options,
      );
    }
    return subscribe(
      this.listeners,
      this.wildcardListeners,
      event,
      listener as EventListener<typeof event>,
      true,
      options,
    );
  }

  off<K extends KnowledgeGraphEventName>(
    event: K,
    listener: EventListener<K>,
  ): void;
  off(event: KnowledgeGraphWildcardEventName, listener: WildcardListener): void;
  off(
    event: KnowledgeGraphEventName | KnowledgeGraphWildcardEventName,
    listener: EventListener<KnowledgeGraphEventName> | WildcardListener,
  ): void {
    if (event === KNOWLEDGE_GRAPH_ALL_EVENTS) {
      for (const record of this.wildcardListeners) {
        if (record.listener === listener) {
          record.active = false;
          this.wildcardListeners.delete(record);
          return;
        }
      }
      return;
    }
    const bucket = this.listeners.get(event);
    if (!bucket) {
      return;
    }
    for (const record of bucket) {
      if (record.listener === listener) {
        record.active = false;
        bucket.delete(record);
        return;
      }
    }
  }

  emit<K extends KnowledgeGraphEventName>(
    type: K,
    payload: KnowledgeGraphEventMap[K],
  ): void {
    if (this.batchDepth > 0) {
      this.batchQueue.push({
        type,
        payload,
      } as BatchedEventEnvelope);
      return;
    }
    this.emitNow(type, payload);
  }

  batch<T>(scope: (bus: EventBus) => T): T {
    const batchId = `batch-${++this.batchCounter}`;
    this.batchDepth += 1;
    try {
      return scope(this);
    } finally {
      this.batchDepth -= 1;
      if (this.batchDepth === 0) {
        const events = this.batchQueue;
        this.batchQueue = [];
        if (events.length > 0) {
          this.emitNow('batch:completed', { batchId, events });
        }
      }
    }
  }

  private pruneInactive(): void {
    for (const [key, bucket] of this.listeners) {
      for (const record of bucket) {
        if (!record.active) {
          bucket.delete(record);
        }
      }
      if (bucket.size === 0) {
        this.listeners.delete(key);
      }
    }
    for (const record of this.wildcardListeners) {
      if (!record.active) {
        this.wildcardListeners.delete(record);
      }
    }
  }

  private deliver<K extends KnowledgeGraphEventName>(
    type: K,
    payload: KnowledgeGraphEventMap[K],
  ): void {
    const snapshot = this.listeners.get(type);
    const typedRecords = snapshot ? [...snapshot] : [];
    dispatchListeners(typedRecords, payload);
    const wildcardSnapshot = [...this.wildcardListeners];
    dispatchWildcard(wildcardSnapshot, {
      type,
      payload,
    } as KnowledgeGraphEventEnvelope);
    this.pruneInactive();
  }

  private emitNow<K extends KnowledgeGraphEventName>(
    type: K,
    payload: KnowledgeGraphEventMap[K],
  ): void {
    this.deliver(type, payload);
  }
}

export function createEventBus(): EventBus {
  return new KnowledgeGraphEventBus();
}
