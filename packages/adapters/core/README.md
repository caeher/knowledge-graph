# @caeher/knowledge-graph-adapter-core

Base común de los adaptadores de visualización. Un adaptador dibuja un `GraphView` con una
biblioteca concreta y traduce sus gestos a eventos comunes.

```ts
import { connectController } from '@caeher/knowledge-graph-adapter-core';
import { createSigmaAdapter } from '@caeher/knowledge-graph-adapter-sigma';

const adapter = createSigmaAdapter(container);
const disconnect = connectController(adapter, controller);

// Al desmontar:
disconnect();
adapter.dispose();
```

`connectController()` dibuja la proyección del controlador, aplica solo las diferencias y
convierte clics, arrastres y encuadre en acciones. Como el estado vive en el controlador,
cambiar de adaptador conserva la selección, los filtros y las posiciones.

Sin controlador, `adapter.update(view)`, `adapter.highlight()` y `adapter.subscribe()` permiten
gobernarlo a mano.

## Convenciones

- El eje `y` de la vista crece hacia abajo, como en SVG y Canvas.
- El encuadre es el punto del grafo en el centro de la pantalla y `zoom`, los píxeles por
  unidad. Mientras el controlador conserve el encuadre por defecto, el adaptador ajusta el
  grafo a su contenedor.
- Los nodos sin posición se reparten en un círculo.

## Escribir un adaptador

Implemente `RenderBackend` y páselo a `createGraphAdapter()`. La base calcula las diferencias,
reparte los eventos y garantiza que nada responde tras `dispose()`. La suite de conformidad está
en `@caeher/knowledge-graph-adapter-core/testing` y requiere Vitest.
