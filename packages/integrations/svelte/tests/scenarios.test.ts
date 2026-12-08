import type { GraphView } from '@caeher/knowledge-graph-graph-view';
import {
  CLIENT_SCENARIOS,
  createScenarioController,
  type MountProbe,
  type ProbeInputs,
} from '@caeher/knowledge-graph-integration-scenarios';
import { mount, unmount } from 'svelte';
import type { Readable } from 'svelte/store';
import { describe, expect, it } from 'vitest';

import Missing from './Missing.svelte';
import Probe from './Probe.svelte';
import Stores from './Stores.svelte';

const mountProbe: MountProbe = (setup) => {
  const element = document.createElement('div');
  const probe = mount(Probe, { target: element, props: { setup } }) as {
    update(inputs: ProbeInputs): void;
  };
  return {
    element,
    update: probe.update,
    destroy: () => void unmount(probe),
  };
};

describe('svelte integration', () => {
  it.each(CLIENT_SCENARIOS)('$name', ({ run }) => run(mountProbe));

  it('subscribes to the controller only while a store is read', () => {
    const { controller, live } = createScenarioController();
    const { selection, view } = mount(Stores, {
      target: document.createElement('div'),
      props: { controller },
    }) as {
      selection: Readable<readonly string[]>;
      view: Readable<GraphView>;
    };
    expect(live()).toBe(0);
    // Lo que cambió sin suscriptores también se ve al suscribirse.
    controller.batch([
      { type: 'select', nodeIds: ['n-a'] },
      { type: 'hide', nodeIds: ['n-b'] },
    ]);
    const seen: unknown[] = [];
    const stops = [
      selection.subscribe((ids) => seen.push(ids)),
      selection.subscribe(() => undefined),
      view.subscribe((value) => seen.push(value.elements.nodes.length)),
    ];
    expect(seen).toEqual([['n-a'], 2]);
    expect(live()).toBe(2);
    for (const stop of stops) {
      stop();
    }
    expect(live()).toBe(0);
  });

  it('explains that the controller is missing', () => {
    expect(() =>
      mount(Missing, { target: document.createElement('div') }),
    ).toThrow('No InteractionController provided');
  });
});
