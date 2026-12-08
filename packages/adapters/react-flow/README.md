# @caeher/knowledge-graph-adapter-react-flow

Conecta un `GraphView` con [React Flow](https://reactflow.dev), pensado para editores de nodos.
`react` y `@xyflow/react` son `peerDependencies`.

```tsx
import { connectController } from '@caeher/knowledge-graph-adapter-core';
import {
  createReactFlowAdapter,
  useReactFlowAdapter,
} from '@caeher/knowledge-graph-adapter-react-flow';
import { ReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/style.css';

function Graph({ controller }) {
  const [adapter] = useState(() => createReactFlowAdapter());
  useEffect(
    () => connectController(adapter, controller),
    [adapter, controller],
  );
  return <ReactFlow {...useReactFlowAdapter(adapter)} />;
}
```

- Los nodos y las relaciones son controlados: un cambio solo sustituye los objetos afectados.
- Al soltar un nodo arrastrado, su posición queda fijada en la vista.
- `nodeType` y `edgeType` eligen componentes propios. Reciben en `data` el elemento original,
  su color, su tamaño y su énfasis. También hay clases como `kg-selected` y `kg-dimmed`.

Llame a `adapter.dispose()` cuando ya no vaya a usar el adaptador, no en la limpieza de un
efecto: el modo estricto de React ejecuta los efectos dos veces.
