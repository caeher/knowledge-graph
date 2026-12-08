# @caeher/knowledge-graph-adapter-d3

Prepara un `GraphView` para dibujarlo con D3 en SVG o Canvas, sin imponer el aspecto.
`d3-selection`, `d3-drag` y `d3-zoom` son `peerDependencies`.

```ts
import { connectController } from '@caeher/knowledge-graph-adapter-core';
import { createD3Adapter } from '@caeher/knowledge-graph-adapter-d3';
import { select } from 'd3-selection';

const root = select(svg).append('g');
const adapter = createD3Adapter({
  render({ nodes, links, transform }) {
    root.attr('transform', transform.toString());
    root
      .selectAll('circle')
      .data(nodes, adapter.key)
      .join((enter) => enter.append('circle').call(adapter.bindNodes))
      .attr('cx', (node) => node.x)
      .attr('cy', (node) => node.y)
      .attr('r', (node) => node.size)
      .attr('fill', (node) => node.fill)
      .classed('selected', (node) => node.emphasis === 'selected');
  },
});
adapter.bindSurface(select(svg));
const disconnect = connectController(adapter, controller);
```

Cada nodo y cada relación conserva su objeto entre actualizaciones, y `link.source` y
`link.target` son los propios nodos. El segundo argumento de `render` indica si cambió el grafo,
el énfasis o el encuadre, para dibujar solo lo necesario.

Con Canvas, use `bindSurface(select(canvas), { canvas: true })`: los gestos se asignan al nodo
que haya bajo el puntero y `bindNodes` no hace falta.
