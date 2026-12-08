import type { GraphAdapter } from '@caeher/knowledge-graph-adapter-core';

import type { RendererId } from './view-settings';

export interface MountedRenderer {
  readonly adapter: GraphAdapter;
  dispose(): void;
}

async function mountSvg(container: HTMLElement): Promise<MountedRenderer> {
  const [{ createD3Adapter }, { select }] = await Promise.all([
    import('@caeher/knowledge-graph-adapter-d3'),
    import('d3-selection'),
  ]);
  const svg = select(container).append('svg').attr('class', 'size-full');
  svg
    .append('marker')
    .attr('id', 'arrow')
    .attr('viewBox', '0 0 10 10')
    .attr('refX', 10)
    .attr('refY', 5)
    .attr('markerWidth', 7)
    .attr('markerHeight', 7)
    .attr('markerUnits', 'userSpaceOnUse')
    .attr('orient', 'auto')
    .append('path')
    .attr('d', 'M0,0L10,5L0,10Z')
    .attr('fill', 'context-stroke');
  const root = svg.append('g');
  const links = root.append('g').attr('fill', 'none');
  const nodes = root.append('g');
  type Link = (typeof adapter.data.links)[number];
  type Node = (typeof adapter.data.nodes)[number];
  const opacity = ({ emphasis }: Link | Node): number =>
    emphasis === 'dimmed' ? 0.15 : 1;
  /** Termina en el borde del nodo para que se vea la flecha. */
  const path = ({ source, target }: Link): string => {
    if (source === target) {
      const { x, y, size } = source;
      return `M${String(x - size)},${String(y)}a${String(size)},${String(size * 1.4)} 0 1 1 ${String(size * 2)},0`;
    }
    const distance = Math.hypot(target.x - source.x, target.y - source.y) || 1;
    const ratio = Math.max(0, 1 - target.size / distance);
    const x = source.x + (target.x - source.x) * ratio;
    const y = source.y + (target.y - source.y) * ratio;
    return `M${String(source.x)},${String(source.y)}L${String(x)},${String(y)}`;
  };
  const adapter = createD3Adapter({
    render(data, reason) {
      root
        .attr('transform', data.transform.toString())
        // El texto mantiene su tamaño al acercarse o alejarse.
        .attr('font-size', 12 / data.transform.k);
      if (reason === 'viewport') {
        return;
      }
      links
        .selectAll<SVGPathElement, Link>('path')
        .data(data.links, adapter.key)
        .join('path')
        .attr('d', path)
        .attr('stroke', (link) => link.stroke)
        .attr('stroke-width', (link) => link.thickness)
        .attr('stroke-dasharray', (link) =>
          link.strokeStyle === 'dashed' ? '5 4' : null,
        )
        .attr('marker-end', (link) => (link.directed ? 'url(#arrow)' : null))
        .attr('opacity', opacity);
      nodes
        .selectAll<SVGGElement, Node>('g')
        .data(data.nodes, adapter.key)
        .join((enter) => {
          const group = enter.append('g').attr('class', 'cursor-pointer');
          group.append('circle');
          group.append('text').attr('text-anchor', 'middle');
          adapter.bindNodes(group);
          return group;
        })
        .attr('transform', (node) => `translate(${node.x},${node.y})`)
        .attr('opacity', opacity)
        .call((group) => {
          group
            .select('circle')
            .attr('r', (node) => node.size)
            .attr('fill', (node) => node.fill)
            .attr('stroke', (node) =>
              node.emphasis === 'selected' || node.emphasis === 'hovered'
                ? '#f59e0b'
                : 'none',
            )
            .attr('stroke-width', 4);
          group
            .select('text')
            .attr('y', (node) => node.size)
            .attr('dy', '1.1em')
            .attr('fill', 'currentColor')
            .text((node) => node.label ?? '');
        });
    },
  });
  adapter.bindSurface(svg as never);
  return {
    adapter,
    dispose() {
      adapter.dispose();
      svg.remove();
    },
  };
}

async function mountThree(container: HTMLElement): Promise<MountedRenderer> {
  const [
    { createThreeAdapter },
    { PerspectiveCamera, Scene, Vector3, WebGLRenderer },
    { OrbitControls },
  ] = await Promise.all([
    import('@caeher/knowledge-graph-adapter-three'),
    import('three'),
    import('three/addons/controls/OrbitControls.js'),
  ]);
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  const labels = document.createElement('div');
  labels.className = 'pointer-events-none absolute inset-0 overflow-hidden';
  container.append(renderer.domElement, labels);
  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 1, 1, 50_000);
  const controls = new OrbitControls(camera, renderer.domElement);
  let frame = 0;
  let framed = false;
  const texts = new Map<string, HTMLSpanElement>();

  const drawLabels = (): void => {
    const visible = new Set<string>();
    for (const { nodeId, text, position } of adapter.getLabels()) {
      visible.add(nodeId);
      let label = texts.get(nodeId);
      if (label === undefined) {
        label = document.createElement('span');
        label.className =
          'absolute top-0 left-0 text-xs whitespace-nowrap will-change-transform';
        labels.append(label);
        texts.set(nodeId, label);
      }
      label.textContent = text;
      const point = adapter.object.localToWorld(position).project(camera);
      const x = ((point.x + 1) / 2) * container.clientWidth;
      const y = ((1 - point.y) / 2) * container.clientHeight + 10;
      label.hidden = point.z > 1;
      label.style.transform = `translate(${String(x)}px, ${String(y)}px) translateX(-50%)`;
    }
    for (const [nodeId, label] of texts) {
      if (!visible.has(nodeId)) {
        label.remove();
        texts.delete(nodeId);
      }
    }
  };
  /** Encuadra todo el grafo hasta que la persona mueve la cámara. */
  const frameGraph = (): void => {
    const bounds = adapter.getBounds();
    if (framed || bounds.isEmpty()) {
      return;
    }
    const center = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());
    const height = Math.max(size.y, size.x / camera.aspect) * 1.15;
    center.y *= -1;
    controls.target.copy(center);
    camera.position.set(
      center.x,
      center.y,
      center.z +
        size.z / 2 +
        height / (2 * Math.tan((camera.fov * Math.PI) / 360)),
    );
    camera.lookAt(center);
  };
  const requestDraw = (): void => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      frameGraph();
      renderer.render(scene, camera);
      drawLabels();
    });
  };
  const adapter = createThreeAdapter({
    camera,
    element: renderer.domElement,
    onChange: requestDraw,
  });
  // Como en los demás renderers, el eje vertical crece hacia abajo.
  adapter.object.scale.y = -1;
  scene.add(adapter.object);
  controls.addEventListener('start', () => {
    framed = true;
  });
  controls.addEventListener('change', requestDraw);
  const observer = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = container;
    if (clientWidth > 0 && clientHeight > 0) {
      renderer.setSize(clientWidth, clientHeight);
      camera.aspect = clientWidth / clientHeight;
      camera.updateProjectionMatrix();
      requestDraw();
    }
  });
  observer.observe(container);
  return {
    adapter,
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      adapter.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      labels.remove();
    },
  };
}

/** Carga solo la biblioteca elegida. Todas reciben la misma vista. */
export async function createRenderer(
  id: RendererId,
  container: HTMLElement,
): Promise<MountedRenderer> {
  switch (id) {
    case 'cytoscape': {
      const { createCytoscapeAdapter } =
        await import('@caeher/knowledge-graph-adapter-cytoscape');
      const { color } = getComputedStyle(document.body);
      const adapter = createCytoscapeAdapter({
        container,
        compoundCommunities: false,
        style: [
          {
            selector: '.kg-node, .kg-edge',
            style: { color, 'font-size': 18, 'min-zoomed-font-size': 5 },
          },
        ],
      });
      return { adapter, dispose: adapter.dispose };
    }
    case 'sigma': {
      const { createSigmaAdapter } =
        await import('@caeher/knowledge-graph-adapter-sigma');
      const { color } = getComputedStyle(document.body);
      const adapter = createSigmaAdapter(container, {
        settings: {
          labelColor: { color },
          edgeLabelColor: { color },
          labelRenderedSizeThreshold: 4,
          itemSizesReference: 'positions',
          zoomToSizeRatioFunction: (ratio) => ratio,
        },
      });
      return { adapter, dispose: adapter.dispose };
    }
    case 'd3':
      return mountSvg(container);
    case 'three':
      return mountThree(container);
    default: {
      const _exhaustive: never = id;
      return _exhaustive;
    }
  }
}
