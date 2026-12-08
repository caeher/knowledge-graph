# @caeher/knowledge-graph-adapter-cytoscape

Dibuja un `GraphView` con [Cytoscape.js](https://js.cytoscape.org), que es una
`peerDependency`.

```ts
import { connectController } from '@caeher/knowledge-graph-adapter-core';
import { createCytoscapeAdapter } from '@caeher/knowledge-graph-adapter-cytoscape';

const adapter = createCytoscapeAdapter({ container });
const disconnect = connectController(adapter, controller);
```

- Cada comunidad es un nodo compuesto que contiene a sus miembros. Se desactiva con
  `compoundCommunities: false`.
- Las relaciones paralelas se separan, los bucles se dibujan y las no dirigidas no llevan
  flecha.
- `style` añade reglas después de las del adaptador. Las clases son `kg-node`, `kg-edge`,
  `kg-community`, `kg-selected`, `kg-hovered`, `kg-highlighted` y `kg-dimmed`.
- Con una instancia propia (`cy`), el adaptador solo gestiona sus elementos. Añada
  `cytoscapeStylesheet()` a su hoja de estilo.
