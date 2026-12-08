/** Reúne las funciones de desconexión y las ejecuta una sola vez, en orden inverso. */
export function createDisposables(): {
  add(dispose: () => void): void;
  dispose(): void;
} {
  let pending: (() => void)[] = [];
  return {
    add(dispose) {
      pending.push(dispose);
    },
    dispose() {
      const current = pending.reverse();
      pending = [];
      for (const dispose of current) {
        dispose();
      }
    },
  };
}
