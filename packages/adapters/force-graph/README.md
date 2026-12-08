# @caeher/knowledge-graph-adapter-force-graph

Conecta un `GraphView` con `react-force-graph-2d` y `react-force-graph-3d`. `react` y el
componente que se use son `peerDependencies`.

```tsx
import { connectController } from '@caeher/knowledge-graph-adapter-core';
import {
  createForceGraph3DAdapter,
  useForceGraphAdapter,
} from '@caeher/knowledge-graph-adapter-force-graph';
import ForceGraph3D from 'react-force-graph-3d';

function Graph({ controller }) {
  const [adapter] = useState(() => createForceGraph3DAdapter());
  useEffect(
    () => connectController(adapter, controller),
    [adapter, controller],
  );
  return <ForceGraph3D {...useForceGraphAdapter(adapter)} />;
}
```

- Por defecto se respetan las posiciones de la vista. Con `layout: 'simulation'`, la biblioteca
  coloca los nodos y solo quedan fijos los que se mueven. `adapter.getPositions()` devuelve el
  resultado para guardarlo.
- En 3D se conserva la coordenada `z`; un layout plano se dibuja en el plano `z = 0`. El eje
  vertical de la escena crece hacia arriba, así que se ve reflejado respecto a 2D.
- Seleccionar un nodo repinta sin reiniciar la simulación.
- En 3D las etiquetas aparecen al pasar el cursor y la cámara es la de la biblioteca: no
  comparte el encuadre con el controlador.
