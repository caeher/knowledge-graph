/** Valor observable con la forma que espera `useSyncExternalStore`. */
export interface SnapshotStore<T> {
  readonly getSnapshot: () => T;
  readonly subscribe: (listener: () => void) => () => void;
  set(value: T): void;
  /** Olvida a los observadores e ignora cambios posteriores. */
  close(): void;
}

export function createSnapshotStore<T>(initial: T): SnapshotStore<T> {
  const listeners = new Set<() => void>();
  let value = initial;
  let closed = false;
  return {
    getSnapshot: () => value,
    subscribe(listener) {
      if (!closed) {
        listeners.add(listener);
      }
      return () => {
        listeners.delete(listener);
      };
    },
    set(next) {
      if (closed || next === value) {
        return;
      }
      value = next;
      for (const listener of [...listeners]) {
        listener();
      }
    },
    close() {
      closed = true;
      listeners.clear();
    },
  };
}
