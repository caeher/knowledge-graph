# @caeher/knowledge-graph-adapter-sigma

Dibuja un `GraphView` con [Sigma.js](https://www.sigmajs.org) 3 y WebGL. Es la opción indicada
para grafos grandes. `sigma`, `@sigma/edge-curve` y `graphology` son `peerDependencies`.

```ts
import { connectController } from '@caeher/knowledge-graph-adapter-core';
import { createSigmaAdapter } from '@caeher/knowledge-graph-adapter-sigma';

const adapter = createSigmaAdapter(container, {
  settings: { labelRenderedSizeThreshold: 8 },
});
const disconnect = connectController(adapter, controller);
```

- Las diferencias entre vistas se aplican sobre el mismo grafo. Seleccionar o pasar el cursor
  solo recalcula el aspecto de los nodos afectados y sus relaciones.
- Las relaciones entre los mismos nodos se abren en abanico; las no dirigidas no llevan flecha.
- `adapter.renderer` da acceso a la instancia de Sigma.

Sigma no dibuja bucles ni trazos discontinuos: siguen en el grafo, pero no se ven. El módulo
necesita un navegador; con renderizado en servidor debe importarse de forma dinámica.
