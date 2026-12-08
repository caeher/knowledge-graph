/* global document */
const SVG = 'http://www.w3.org/2000/svg';

function svg(name, attributes) {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, String(value));
  }
  return element;
}

/**
 * Adaptador mínimo: dibuja un `GraphView` y avisa de los clics en los nodos.
 * No conoce el controlador.
 */
export function createSvgAdapter(container, { onNodeClick }) {
  const root = svg('svg', {
    viewBox: '-150 -150 300 300',
    width: 480,
    height: 480,
  });
  root.addEventListener('click', (event) => {
    const node = event.target.closest('[data-node]');
    if (node !== null) {
      onNodeClick(node.getAttribute('data-node'));
    }
  });
  container.append(root);

  return {
    render({ elements, positions, visuals }) {
      const edges = elements.edges.map((edge) => {
        const source = positions.nodes[edge.source];
        const target = positions.nodes[edge.target];
        const { stroke, thickness } = visuals.edges[edge.id];
        return svg('line', {
          x1: source.x,
          y1: source.y,
          x2: target.x,
          y2: target.y,
          stroke,
          'stroke-width': thickness,
        });
      });
      const nodes = elements.nodes.map(({ id }) => {
        const { x, y } = positions.nodes[id];
        const { fill, size, label } = visuals.nodes[id];
        const group = svg('g', {
          'data-node': id,
          transform: `translate(${x} ${y})`,
        });
        const text = svg('text', { y: size + 14, 'text-anchor': 'middle' });
        text.textContent = label ?? '';
        group.append(svg('circle', { r: size, fill }), text);
        return group;
      });
      root.replaceChildren(...edges, ...nodes);
    },
    /** Resalta sin volver a dibujar el grafo. */
    highlight(nodeIds) {
      for (const node of root.querySelectorAll('[data-node]')) {
        const selected = nodeIds.includes(node.getAttribute('data-node'));
        node
          .querySelector('circle')
          .setAttribute('stroke', selected ? 'black' : 'none');
      }
    },
    destroy() {
      root.remove();
    },
  };
}
