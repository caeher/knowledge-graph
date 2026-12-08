# @caeher/knowledge-graph-graph-view

Modelo visual **headless** del grafo, independiente del modelo semántico
(`graph-model`) y de cualquier motor de renderizado.

No usa DOM, Canvas, SVG, WebGL ni frameworks de UI. Un adaptador de
visualización (Sigma, Cytoscape, etc.) consume esta vista; este paquete no
pinta nada.

## Tres capas independientes

1. **Elementos** — nodos, aristas y comunidades copiados del snapshot.
2. **Posiciones** — coordenadas `{ x, y }` (opcional `z`) por nodo.
3. **Atributos visuales** — color, tamaño, trazo, grosor y etiquetas.

Cambiar el estilo (`applyStyle`) recalcula solo los atributos visuales: las
posiciones y los elementos se reutilizan por referencia y el grafo semántico
no se modifica. Asignar posiciones (`applyPositions`) no toca el estilo.

## Reglas de estilo

- Tamaño de nodo según una métrica (`weight` u otra clave) con escala
  lineal, logarítmica o de cuantiles.
- Color por comunidad o por tipo de nodo.
- Trazo continuo o discontinuo (por defecto, discontinuo si la arista no es
  dirigida).
- Grosor de arista según el peso.
- Etiquetas de nodo y, opcionalmente, de arista.

## Paletas

Temas `light` y `dark`. El color de una comunidad se elige con un hash
estable de su **id**: si el detector reasigna los mismos ids, los colores se
conservan.

## Diffs e incremento

`diffGraphViews` compara dos vistas y lista altas, bajas, movimientos y
restilos para que un renderer no redibuje el grafo entero.

La vista es un grafo JSON (objetos y arrays planos). `serializeGraphView` /
`deserializeGraphView` hacen el ida y vuelta.
