# @caeher/knowledge-graph-integration-angular

Capa fina de Angular sobre `@caeher/knowledge-graph-interaction-controller`: un
servicio inyectable con signals y observables. La lógica permanece en el
controlador.

`@angular/core`, `@angular/common` (>= 20) y `rxjs` son `peerDependencies`. En
el servidor, los signals leen el estado sin suscribirse, buscar ni consultar.

## Uso

```ts
bootstrapApplication(App, {
  providers: [provideInteractionController(controller)],
});

@Component({
  selector: 'app-explorer',
  template: `{{ selection().join() }} · {{ neighbors().status }}`,
})
class Explorer {
  private readonly interaction = inject(InteractionService);
  readonly term = signal('');
  readonly view = this.interaction.graphView();
  readonly selection = this.interaction.select((state) => state.selection);
  readonly zoom$ = this.interaction.select$((state) => state.viewport.zoom);
  readonly results = this.interaction.search(() => this.term());
  readonly neighbors = this.interaction.query(
    (store, signal) => store.highlightNeighbors(this.selection(), { signal }),
    () => [this.selection()],
  );
}
```

Cada signal pertenece al componente que lo crea: al destruirlo se liberan sus
suscripciones y se cancelan sus consultas. Fuera de un contexto de inyección hay
que indicar el dueño con `{ injector }`. Los observables (`select$`) se liberan
al cancelar su suscripción, como hace `async`.

Un selector no notifica si su valor no cambia. Las consultas también se cancelan
al cambiar las dependencias.

Ejemplo ejecutable en `example/`.
