// @vitest-environment jsdom
import '@angular/compiler';
import { createEnvironmentInjector, Injector } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import {
  CLIENT_SCENARIOS,
  createScenarioController,
  type MountProbe,
} from '@caeher/knowledge-graph-integration-scenarios';
import { describe, expect, it } from 'vitest';

import {
  InteractionService,
  provideInteractionController,
  type InteractionController,
} from '../src/index.js';
import { createProbe } from './probe.js';

const mountProbe: MountProbe = async (setup) => {
  const { component, config, inputs } = createProbe(setup);
  const element = document.createElement('div');
  const host = element.appendChild(document.createElement('app-root'));
  const app = await createApplication(config);
  const probe = app.bootstrap(component, host);
  return {
    element,
    update: (next) => {
      inputs.set(next);
    },
    // Solo el componente: la aplicación y el servicio siguen vivos.
    destroy: () => {
      probe.destroy();
    },
  };
};

const createApp = (controller: InteractionController) =>
  createApplication({ providers: [provideInteractionController(controller)] });

describe('angular integration', () => {
  it.each(CLIENT_SCENARIOS)('$name', ({ run }) => run(mountProbe));

  it('exposes observables that release their subscription', async () => {
    const { controller, live } = createScenarioController();
    const app = await createApp(controller);
    const selection$ = app.injector
      .get(InteractionService)
      .select$((state) => ({ ids: state.selection }));
    expect(live()).toBe(0);
    const seen: string[] = [];
    const subscription = selection$.subscribe(({ ids }) => {
      seen.push(ids.join());
    });
    controller.dispatch({ type: 'set-viewport', viewport: { zoom: 2 } });
    controller.dispatch({ type: 'select', nodeIds: ['n-a'] });
    expect(seen).toEqual(['', 'n-a']);
    expect(live()).toBe(1);
    subscription.unsubscribe();
    expect(live()).toBe(0);
    app.destroy();
  });

  it('needs an injector outside an injection context', async () => {
    const { controller, live } = createScenarioController();
    const app = await createApp(controller);
    const service = app.injector.get(InteractionService);
    expect(() => service.select((state) => state.selection)).toThrow('NG0203');
    const owner = createEnvironmentInjector([], app.injector);
    const selection = service.select((state) => state.selection, {
      injector: owner.get(Injector),
    });
    controller.dispatch({ type: 'select', nodeIds: ['n-b'] });
    expect(selection()).toEqual(['n-b']);
    owner.destroy();
    expect(live()).toBe(0);
    app.destroy();
  });
});
