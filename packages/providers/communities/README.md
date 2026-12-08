# @caeher/knowledge-graph-provider-communities

Detección de comunidades (Louvain, Leiden, Girvan-Newman, propagación de
etiquetas y componentes conexas) independiente de coordenadas de layout.

La partición se acompaña de algoritmo, parámetros y huella del grafo. La misma
semilla produce la misma asignación, con independencia del orden de inserción.

- Las relaciones paralelas suman sus pesos y un nodo aislado forma su propia
  comunidad. `directed` solo afecta a `connected-components` con
  `componentMode: 'strong'`; el resto agrupa por afinidad en ambos sentidos.
- Leiden admite `qualityFunction: 'modularity'` o `'cpm'` y devuelve niveles
  anidados mediante `level` y `parentId`.
- Girvan-Newman exige `maxCommunities` y rechaza grafos de más de `maxNodes`
  nodos (500 por defecto).
