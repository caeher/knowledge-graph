# @caeher/knowledge-graph-adapter-three

Dibuja un `GraphView` en una escena de [Three.js](https://threejs.org), que es una
`peerDependency`. La escena, la cámara y el bucle de dibujo son de la aplicación.

```ts
import { connectController } from '@caeher/knowledge-graph-adapter-core';
import { createThreeAdapter } from '@caeher/knowledge-graph-adapter-three';

const adapter = createThreeAdapter({ camera, element: renderer.domElement });
scene.add(adapter.object);
const disconnect = connectController(adapter, controller);

// Al desmontar, libera también los buffers y programas de la GPU:
disconnect();
adapter.dispose();
```

- Los nodos comparten un buffer de posiciones, colores y tamaños; las relaciones, otro. Una
  selección solo escribe el énfasis de los nodos afectados.
- Se conserva la coordenada `z`; un layout plano queda en el plano `z = 0`. El eje vertical de
  Three.js crece hacia arriba: use `adapter.object.scale.y = -1` para verlo como en 2D.
- `pick()` identifica el nodo bajo un punto, `getBounds()` ayuda a encuadrar la cámara y
  `getLabels()` da los textos para superponerlos, porque Three.js no dibuja texto.

No arrastra nodos, no comparte el encuadre con el controlador ni dibuja trazos discontinuos.
