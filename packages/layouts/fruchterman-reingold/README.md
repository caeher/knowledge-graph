# @caeher/knowledge-graph-layout-fruchterman-reingold

Algoritmo de Fruchterman-Reingold en 2D y 3D para grafos pequeños: reparte los nodos con
distancias uniformes. Compara todos los pares, así que rechaza más de `maxNodes` (1000 por
defecto).

```ts
import { createFruchtermanReingoldLayout } from '@caeher/knowledge-graph-layout-fruchterman-reingold';

const layout = await createFruchtermanReingoldLayout().compute(
  { nodes, edges, options: { dimensions: 3 } },
  ctx,
);
```

Opciones propias: `dimensions`, `gravity` y `maxNodes`.

Las opciones compartidas, la recolocación local y la animación se describen en
[`layout-force-core`](../force-core/README.md).
