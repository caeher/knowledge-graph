import { expect, it, vi } from 'vitest';

import { createEventBus } from '../src/index.js';

it('once se ejecuta una sola vez aunque el listener vuelva a emitir', () => {
  const bus = createEventBus();
  const listener = vi.fn(() => {
    bus.emit('graph:updated', { revision: '2' });
  });
  bus.once('graph:updated', listener);
  bus.emit('graph:updated', { revision: '1' });
  expect(listener).toHaveBeenCalledTimes(1);
});

it('un listener asíncrono que falla no produce un rechazo sin tratar', async () => {
  const unhandled = vi.fn();
  process.on('unhandledRejection', unhandled);
  try {
    const bus = createEventBus();
    bus.on('graph:updated', async () => {
      throw new Error('fallo');
    });
    bus.emit('graph:updated', { revision: '1' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(unhandled).not.toHaveBeenCalled();
  } finally {
    process.off('unhandledRejection', unhandled);
  }
});

it('darse de baja libera la señal', () => {
  const { signal } = new AbortController();
  const remove = vi.spyOn(signal, 'removeEventListener');
  createEventBus().on('graph:updated', () => undefined, { signal })();
  expect(remove).toHaveBeenCalledTimes(1);
});
