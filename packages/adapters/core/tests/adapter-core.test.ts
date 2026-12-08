import { createInteractionController } from '@caeher/knowledge-graph-interaction-controller';
import { describe, expect, it, vi } from 'vitest';

import {
  changedEmphasis,
  connectController,
  edgeEmphasis,
  EMPTY_HIGHLIGHT,
} from '../src/index.js';
import {
  adapterFixture,
  ADAPTER_FIXTURE_POSITIONS,
  defineAdapterConformanceSuite,
} from '../src/testing/index.js';
import { createMemoryProbe } from './memory-backend.js';

defineAdapterConformanceSuite({ name: 'memory', create: createMemoryProbe });

describe('énfasis', () => {
  it('cambiar la selección solo afecta a los nodos implicados', () => {
    const ids = ['a', 'b', 'c'];
    const selected = { ...EMPTY_HIGHLIGHT, selected: new Set(['a']) };
    expect(changedEmphasis(EMPTY_HIGHLIGHT, selected, ids)).toEqual(
      new Set(['a']),
    );
    const path = { ...EMPTY_HIGHLIGHT, highlighted: new Set(['a', 'b']) };
    expect(changedEmphasis(EMPTY_HIGHLIGHT, path, ids)).toEqual(new Set(ids));
    expect(edgeEmphasis(path, { source: 'a', target: 'b' })).toBe(
      'highlighted',
    );
    expect(edgeEmphasis(path, { source: 'b', target: 'c' })).toBe('dimmed');
  });
});

describe('connectController', () => {
  it('no devuelve al adaptador el encuadre que acaba de emitir', async () => {
    const probe = createMemoryProbe();
    const setViewport = vi.spyOn(probe.adapter, 'setViewport');
    const controller = createInteractionController({ graph: adapterFixture() });
    connectController(probe.adapter, controller);
    expect(setViewport).not.toHaveBeenCalled();
    await probe.moveViewport!({ x: 1, y: 2, zoom: 3 });
    expect(controller.getSnapshot().viewport).toEqual({ x: 1, y: 2, zoom: 3 });
    expect(setViewport).not.toHaveBeenCalled();
  });

  it('onEvent puede sustituir la acción por defecto', () => {
    const probe = createMemoryProbe();
    const controller = createInteractionController({ graph: adapterFixture() });
    connectController(probe.adapter, controller, {
      onEvent: (event) => event.type !== 'background-click',
    });
    probe.clickNode('a', false);
    probe.clickBackground();
    expect(controller.getSnapshot().selection).toEqual(['a']);
  });

  it('conserva el estado al cambiar de adaptador', () => {
    const controller = createInteractionController({ graph: adapterFixture() });
    controller.setPositions(ADAPTER_FIXTURE_POSITIONS);
    const first = createMemoryProbe();
    const disconnect = connectController(first.adapter, controller);
    first.clickNode('a', false);
    first.dragNode!('a', { x: 5, y: 6 });
    disconnect();
    first.adapter.dispose();

    const second = createMemoryProbe();
    connectController(second.adapter, controller);
    expect(second.isEmphasized('a')).toBe(true);
    expect(second.nodePosition('a')).toMatchObject({ x: 5, y: 6 });
  });
});
