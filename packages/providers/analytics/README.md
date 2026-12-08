# @caeher/knowledge-graph-provider-analytics

Algoritmos intercambiables de centralidad (PageRank, grado, intermediación,
cercanía y vector propio) con resultados como **anotaciones** separadas de
`properties` del grafo.

Las métricas se acompañan de algoritmo, parámetros y huella del grafo para
detectar resultados desactualizados.

## Métricas estructurales, rutas y predicción

Además de `run()` (centralidad), el provider expone APIs del paquete para
describir la forma del grafo y sugerir conexiones que faltan.

- `computeStructuralMetrics`: densidad, coeficiente de agrupamiento (proyección
  no dirigida) y componentes conexas débiles y fuertes.
- `findWeightedPaths`: ruta más corta y K alternativas (Yen).
- `predictLinks`: vecinos comunes, Jaccard, Adamic-Adar y asignación de
  recursos. Devuelve **sugerencias**; no crea relaciones.
- `analyzeNeighborhood`: vecinos, grado y agrupamiento local de un nodo.

### Peso (afinidad) frente a coste de ruta

El `weight` de una relación en el modelo expresa **afinidad**: un valor más
alto significa más relación, no un tramo más caro. Cercanía e
intermediación con `useWeight` recorren el grafo con distancia `1 / weight`: una
relación fuerte acerca a sus extremos. Para compararlas con NetworkX hay que
darle ese inverso como `distance` o `weight`.

Las rutas ponderadas **no** reutilizan la afinidad como coste. Hay que elegir
una función de coste:

| `cost`       | Fórmula       | Cuándo usarla                                     |
| ------------ | ------------- | ------------------------------------------------- |
| `reciprocal` | `1 / weight`  | Por defecto. Convierte afinidad en coste.         |
| `identity`   | `weight`      | El peso ya es una distancia (como NetworkX).      |
| `one-minus`  | `1 - weight`  | Afinidad normalizada en `[0, 1]`.                 |
| `(w) => …`   | personalizada | Costes no negativos y finitos; el resto se omite. |

Los candidatos de predicción se limitan a pares no adyacentes a pocos saltos
(por defecto 2). No se evalúa el producto cartesiano de nodos.
