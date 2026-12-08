import {
  KnowledgeGraphProviderError,
  type Provider,
} from '@caeher/knowledge-graph-contracts';
import { describe, expect, it, vi } from 'vitest';

import { KNOWLEDGE_GRAPH_ALL_EVENTS, createEventBus } from '../src/index.js';

const sampleProvider = {
  name: 'demo',
  version: '1.0.0',
  kind: 'llm',
  capabilities: ['batch'],
  execution: 'local',
} satisfies Provider<'llm'>;

describe('createEventBus', () => {
  it('delivers typed provider events', () => {
    const bus = createEventBus();
    const handler = vi.fn();
    bus.on('provider:registered', handler);
    const payload = { provider: sampleProvider } as const;
    bus.emit('provider:registered', payload);
    expect(handler).toHaveBeenCalledWith(payload);
  });

  it('isolates listener errors', () => {
    const bus = createEventBus();
    const failing = vi.fn(() => {
      throw new Error('listener failed');
    });
    const healthy = vi.fn();
    bus.on('pipeline:started', failing);
    bus.on('pipeline:started', healthy);
    expect(() =>
      bus.emit('pipeline:started', {
        pipelineId: 'p1',
        executionId: 'run-1',
      }),
    ).not.toThrow();
    expect(failing).toHaveBeenCalledTimes(1);
    expect(healthy).toHaveBeenCalledTimes(1);
  });

  it('does not skip remaining listeners when unsubscribing during emit', () => {
    const bus = createEventBus();
    const third = vi.fn();
    const second = vi.fn();
    const first = vi.fn(() => {
      bus.off('node:created', second);
    });
    bus.on('node:created', first);
    bus.on('node:created', second);
    bus.on('node:created', third);
    const node = {
      id: 'n1',
      type: 'entity',
      label: 'A',
      aliases: [],
      weight: 1,
      properties: {},
      metadata: {},
      provenance: [],
      createdAt: '2020-01-01T00:00:00.000Z',
      updatedAt: '2020-01-01T00:00:00.000Z',
    };
    bus.emit('node:created', { node });
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    expect(third).toHaveBeenCalledTimes(1);
  });

  it('supports once, off and AbortSignal cancellation', () => {
    const bus = createEventBus();
    const onceHandler = vi.fn();
    bus.once('graph:updated', onceHandler);
    bus.emit('graph:updated', { revision: '1' });
    bus.emit('graph:updated', { revision: '2' });
    expect(onceHandler).toHaveBeenCalledTimes(1);

    const persistent = vi.fn();
    const unsubscribe = bus.on('graph:updated', persistent);
    bus.off('graph:updated', persistent);
    bus.emit('graph:updated', { revision: '3' });
    expect(persistent).not.toHaveBeenCalled();
    void unsubscribe;

    const controller = new AbortController();
    const aborted = vi.fn();
    bus.on('graph:updated', aborted, { signal: controller.signal });
    controller.abort();
    bus.emit('graph:updated', { revision: '4' });
    expect(aborted).not.toHaveBeenCalled();
  });

  it('notifies wildcard listeners with envelopes', () => {
    const bus = createEventBus();
    const wildcard = vi.fn();
    bus.on(KNOWLEDGE_GRAPH_ALL_EVENTS, wildcard);
    const error = new KnowledgeGraphProviderError('provider down');
    bus.emit('provider:error', { provider: sampleProvider, error });
    expect(wildcard).toHaveBeenCalledWith({
      type: 'provider:error',
      payload: { provider: sampleProvider, error },
    });
  });

  it('batches emissions into batch:completed', () => {
    const bus = createEventBus();
    const granular = vi.fn();
    const batchHandler = vi.fn();
    bus.on('node:created', granular);
    bus.on('batch:completed', batchHandler);

    bus.batch((scoped) => {
      expect(scoped.batching).toBe(true);
      const node = {
        id: 'n1',
        type: 'entity',
        label: 'A',
        aliases: [],
        weight: 1,
        properties: {},
        metadata: {},
        provenance: [],
        createdAt: '2020-01-01T00:00:00.000Z',
        updatedAt: '2020-01-01T00:00:00.000Z',
      };
      scoped.emit('node:created', { node });
      scoped.emit('node:created', { node: { ...node, id: 'n2' } });
    });

    expect(granular).not.toHaveBeenCalled();
    expect(batchHandler).toHaveBeenCalledTimes(1);
    const payload = batchHandler.mock.calls[0]?.[0];
    expect(payload?.events).toHaveLength(2);
    expect(payload?.batchId).toMatch(/^batch-/);
  });
});
