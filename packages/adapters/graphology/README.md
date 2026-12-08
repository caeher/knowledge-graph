# @caeher/knowledge-graph-adapter-graphology

Conversión entre los modelos de Knowledge Graph y [Graphology](https://graphology.github.io),
que es una `peerDependency`.

- `snapshotToGraphology()` y `graphologyToSnapshot()` convierten el modelo semántico en ambos
  sentidos, por ejemplo para ejecutar un algoritmo de Graphology.
- `viewToGraphology()` y `applyViewDiff()` crean y actualizan el grafo que dibuja un renderer,
  con `x`, `y`, `size`, `color` y `label`. `viewElementsFromGraphology()` recupera los elementos
  y las posiciones.

Los grafos son multigrafos mixtos: admiten relaciones paralelas, dirigidas, no dirigidas y
bucles, con los mismos ids.
