import '@angular/compiler';
import {
  Component,
  computed,
  inject,
  provideZonelessChangeDetection,
  signal,
  type ApplicationConfig,
} from '@angular/core';
import type { ProbeSetup } from '@caeher/knowledge-graph-integration-scenarios';

import {
  InteractionService,
  provideInteractionController,
} from '../src/index.js';

export function createProbe(setup: ProbeSetup) {
  const inputs = signal(setup.inputs);

  class Probe {
    readonly interaction = inject(InteractionService);
    readonly selected = this.interaction.select((state) => ({
      ids: state.selection,
    }));
    readonly currentZoom = this.interaction.select(
      (state) => state.viewport.zoom,
    );
    readonly view = this.interaction.graphView();
    readonly found = this.interaction.search(() => inputs().term);
    readonly answer = this.interaction.query(
      (store, abort) => setup.query(store, abort, inputs().key),
      () => [inputs().key],
    );

    readonly selection = computed(() => {
      setup.onRender('selection');
      return this.selected().ids.join();
    });
    readonly zoom = computed(() => {
      setup.onRender('zoom');
      return this.currentZoom();
    });
    readonly nodes = computed(() => {
      setup.onRender('nodes');
      return this.view().elements.nodes.length;
    });
    readonly results = computed(() => this.found().join());
    readonly query = computed(() => {
      const { status, data, error } = this.answer();
      return `${status}:${data ?? String(error ?? '')}`;
    });
  }

  Component({
    selector: 'app-root',
    template: `
      <p data-part="selection">{{ selection() }}</p>
      <p data-part="zoom">{{ zoom() }}</p>
      <p data-part="nodes">{{ nodes() }}</p>
      <p data-part="results">{{ results() }}</p>
      <p data-part="query">{{ query() }}</p>
    `,
  })(Probe);
  const config: ApplicationConfig = {
    providers: [
      provideZonelessChangeDetection(),
      provideInteractionController(setup.controller),
    ],
  };
  return { component: Probe, config, inputs };
}
