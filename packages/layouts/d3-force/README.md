# @caeher/knowledge-graph-layout-d3-force

Simulación de D3 Force en 2D y 3D, con fuerzas configurables. Usa `d3-force-3d`, la variante de
`d3-force` que admite ambas dimensiones.

```ts
import { createD3ForceLayout } from '@caeher/knowledge-graph-layout-d3-force';

const layout = await createD3ForceLayout().compute(
  { nodes, edges, options: { dimensions: 3, repulsion: 300 } },
  ctx,
);
```

Opciones propias: `dimensions`, `repulsion`, `repulsionDistance`, `theta`, `linkStrength`,
`gravity`, `velocityDecay` y `alpha`.

Las opciones compartidas, la recolocación local y la animación se describen en
[`layout-force-core`](../force-core/README.md).
