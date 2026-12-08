// Compila las plantillas en el navegador; con Angular CLI no hace falta.
import '@angular/compiler';
import { AsyncPipe } from '@angular/common';
import {
  Component,
  inject,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import {
  InteractionService,
  provideInteractionController,
} from '@caeher/knowledge-graph-integration-angular';

import { controller } from './graph.js';

// En TypeScript se escribe como decorador: `@Component({ … }) class Explorer`.
const Explorer = Component({
  selector: 'app-root',
  imports: [AsyncPipe],
  template: `
    <label>Buscar <input (input)="term.set($event.target.value)" /></label>
    @for (node of view().elements.nodes; track node.id) {
      <button (click)="select(node.id)">{{ node.label }}</button>
    }
    <p>Selección: {{ selection().join() }}</p>
    <p>Zoom: {{ zoom$ | async }}</p>
    <p>Resultados: {{ results().join() }}</p>
    <p>
      Consulta: {{ neighbors().status }}
      {{ neighbors().data?.highlightedNeighbors?.join() }}
    </p>
  `,
})(
  class {
    interaction = inject(InteractionService);
    term = signal('');
    view = this.interaction.graphView();
    selection = this.interaction.select((state) => state.selection);
    zoom$ = this.interaction.select$((state) => state.viewport.zoom);
    results = this.interaction.search(() => this.term());
    // Los vecinos se consultan de nuevo con cada selección.
    neighbors = this.interaction.query(
      (store, signal) => store.highlightNeighbors(this.selection(), { signal }),
      () => [this.selection()],
    );

    select(nodeId) {
      this.interaction.controller.dispatch({
        type: 'select',
        nodeIds: [nodeId],
      });
    }
  },
);

await bootstrapApplication(Explorer, {
  providers: [
    provideZonelessChangeDetection(),
    provideInteractionController(controller),
  ],
});
