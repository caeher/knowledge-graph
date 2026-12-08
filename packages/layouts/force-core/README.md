# @caeher/knowledge-graph-layout-force-core

Base común de los layouts de fuerzas: posiciones iniciales reproducibles, nodos fijos,
recolocación local, separación de nodos, agrupación por comunidad y ejecución por pasos. Se
instala con cada layout; solo hace falta usarlo directamente para escribir uno nuevo con
`createForceLayoutProvider()`.

Opciones compartidas: `seed`, `iterations`, `spacing`, `preventOverlap`, `communityStrength`,
`incremental` y `maxDrift`.

## Añadir nodos sin alterar el mapa

```ts
const next = await layout.compute(
  { nodes, edges, previous, options: { incremental: true } },
  ctx,
);
```

Cada nodo nuevo aparece junto a sus vecinos. Estos pueden moverse hasta `spacing` para hacerle
sitio y los demás, como mucho, `maxDrift` (una décima parte de `spacing` por defecto).
`previous` puede venir de cualquier algoritmo.

## Animar, pausar y cancelar

```ts
import { startLayoutSimulation } from '@caeher/knowledge-graph-contracts';

const simulation = startLayoutSimulation(layout, { nodes, edges }, ctx, {
  onProgress: ({ layout }) => draw(layout.positions),
  nextFrame: () => new Promise((done) => requestAnimationFrame(() => done())),
});
simulation.pause();
simulation.resume();
await simulation.finished;
```

Cada fotograma avanza `iterationsPerStep` iteraciones. El resultado final es el mismo que el de
`compute()`.
