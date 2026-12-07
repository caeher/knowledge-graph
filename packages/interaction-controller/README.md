# @knowledge-graph/interaction-controller

Estado de exploración del grafo **independiente del framework**. Sirve a React,
Vue, Angular, Svelte o JavaScript puro: no usa hooks, señales ni el DOM.

## Estado

Selección, nodo bajo el cursor, expandidos, ocultos, filtros, comunidad activa,
resultados de búsqueda, profundidad de vecindario, rutas y vecinos resaltados,
y encuadre (`viewport`).

Las acciones son uniones discriminadas. `batch` agrupa varias en una sola
notificación a los suscriptores.

`subscribe()` y `getSnapshot()` reutilizan referencias cuando un campo no
cambia. Un selector no notifica si su valor sigue siendo el mismo (igualdad
estructural poco profunda por defecto).

Al sincronizar un snapshot (`setGraph`), los ids que ya no existen salen de la
selección, de los filtros y del resto de colecciones.

El historial `back` / `forward` cubre la navegación. `serialize` / `restore`
permiten compartir una vista.
