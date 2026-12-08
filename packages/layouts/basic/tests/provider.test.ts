import { KnowledgeGraphCancelledError } from '@caeher/knowledge-graph-contracts';
import { createEventBus } from '@caeher/knowledge-graph-event-system';
import { describe, expect, it, vi } from 'vitest';

import {
  LAYOUT_CAPABILITIES,
  createBasicLayoutProvider,
} from '../src/index.js';
import { chainSnapshot, ctx, inputFor } from './fixtures.js';

describe('LayoutProvider contract', () => {
  it('declares 2d, 3d, fixed-nodes and incremental capabilities', () => {
    const provider = createBasicLayoutProvider();
    expect(provider.kind).toBe('layout');
    expect(provider.execution).toBe('local');
    expect(provider.capabilities).toEqual(LAYOUT_CAPABILITIES);
    expect(provider.capabilities).toEqual([
      '2d',
      '3d',
      'fixed-nodes',
      'incremental',
    ]);
  });

  it('computes fully and by steps until done', async () => {
    const provider = createBasicLayoutProvider();
    const input = inputFor(chainSnapshot(), 'hierarchical');
    const full = await provider.compute(input, ctx);
    let state = await provider.step(input, ctx);
    expect(state.done).toBe(false);
    expect(state.phase).toBe('structure');
    state = await provider.step(input, ctx, state);
    expect(state.done).toBe(true);
    expect(state.phase).toBe('placed');
    expect(state.layout.positions).toEqual(full.positions);

    const circular = await provider.step(
      inputFor(chainSnapshot(), 'circular'),
      ctx,
    );
    expect(circular.done).toBe(true);
  });

  it('cancels via AbortSignal and cancel()', async () => {
    const provider = createBasicLayoutProvider();
    const input = inputFor(chainSnapshot(), 'radial');
    const aborted = new AbortController();
    aborted.abort();
    await expect(
      provider.compute(input, { ...ctx, signal: aborted.signal }),
    ).rejects.toBeInstanceOf(KnowledgeGraphCancelledError);

    const state = await provider.step(input, ctx);
    const cancelled = provider.cancel(state);
    expect(cancelled.cancelled).toBe(true);
    await expect(provider.step(input, ctx, cancelled)).rejects.toBeInstanceOf(
      KnowledgeGraphCancelledError,
    );
  });

  it('emits layout:computed when a layout finishes', async () => {
    const events = createEventBus();
    const handler = vi.fn();
    events.on('layout:computed', handler);
    const provider = createBasicLayoutProvider({ events });
    const layout = await provider.compute(
      inputFor(chainSnapshot(), 'grid'),
      ctx,
    );

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({
      layoutId: 'layout-test',
      algorithm: 'grid',
      nodeCount: 3,
      durationMs: expect.any(Number),
    });
    expect(layout.parameters.algorithm).toBe('grid');
    expect(layout.bounds.maxX).toBeGreaterThanOrEqual(layout.bounds.minX);
  });
});
