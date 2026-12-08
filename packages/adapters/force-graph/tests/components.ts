import { createElement, type ReactElement } from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import ForceGraph3D from 'react-force-graph-3d';

import {
  useForceGraphAdapter,
  type ForceGraph2DHandlers,
  type ForceGraphAdapter,
  type ForceGraphLink,
  type ForceGraphNode,
} from '../src/index.js';

// Solo se comprueban los tipos: ambos componentes necesitan un navegador.
export function Graph2D(props: {
  adapter: ForceGraphAdapter<ForceGraph2DHandlers>;
}): ReactElement {
  return createElement(
    ForceGraph2D<ForceGraphNode, ForceGraphLink>,
    useForceGraphAdapter(props.adapter),
  );
}

export function Graph3D(props: { adapter: ForceGraphAdapter }): ReactElement {
  return createElement(
    ForceGraph3D<ForceGraphNode, ForceGraphLink>,
    useForceGraphAdapter(props.adapter),
  );
}
