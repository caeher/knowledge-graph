# @caeher/knowledge-graph-layout-force-atlas2

Disposición orgánica en 2D con ForceAtlas2: los grupos conectados se juntan y los demás se
separan. Aproxima la repulsión lejana con Barnes-Hut desde 250 nodos. Es la opción recomendada
para grafos medianos y grandes.

```ts
import { createForceAtlas2Layout } from '@caeher/knowledge-graph-layout-force-atlas2';

const layout = await createForceAtlas2Layout().compute(
  { nodes, edges, options: { seed: 7, communityStrength: 0.5 } },
  ctx,
);
```

Opciones propias: `gravity`, `strongGravity`, `linLog`, `barnesHut`, `barnesHutTheta`,
`jitterTolerance` y `edgeWeightInfluence`.

Las opciones compartidas, la recolocación local y la animación se describen en
[`layout-force-core`](../force-core/README.md).
