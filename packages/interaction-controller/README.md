# @caeher/knowledge-graph-interaction-controller

Estado de exploración del grafo **independiente del framework**. Sirve a React,
Vue, Angular, Svelte o JavaScript puro: no usa hooks, señales ni el DOM.

## Estado

Selección, nodo bajo el cursor, expandidos, ocultos, filtros, comunidad activa,
resultados de búsqueda, profundidad de vecindario, rutas y vecinos resaltados,
encuadre (`viewport`), foco local, comunidades contraídas y posiciones.

Las acciones son uniones discriminadas. `batch` agrupa varias en una sola
notificación a los suscriptores.

`subscribe()` y `getSnapshot()` reutilizan referencias cuando un campo no
cambia. Un selector no notifica si su valor sigue siendo el mismo (igualdad
estructural poco profunda por defecto).

Al sincronizar un snapshot (`setGraph`), los ids que ya no existen salen de la
selección, de los filtros y del resto de colecciones.

El historial `back` / `forward` cubre la navegación. `serialize` / `restore`
permiten compartir una vista.

## Proyección visible

`project()` calcula un subgrafo a partir del grafo (o del conjunto cargado) y
del estado. No muta el snapshot original. Toda relación del resultado tiene
ambos extremos visibles.

Filtros: tipo de nodo, tipo de relación, comunidad, peso, confianza y origen.
La vista local (`focusNodeId` + `depth`) limita el entorno de un nodo. Se
pueden ocultar nodos aislados y aristas entre comunidades.

Contraer una comunidad la sustituye por un nodo agregado con relaciones
resumidas. Expandirla restaura la vista anterior, incluidas las posiciones.

## Carga bajo demanda

Con un `GraphQuerySource` (sin snapshot completo) `loadNeighbors()` incorpora
solo el vecindario pedido. La proyección opera sobre ese conjunto cargado.
