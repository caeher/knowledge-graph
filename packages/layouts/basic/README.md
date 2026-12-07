# @knowledge-graph/layout-basic

Cálculo de posiciones 2D/3D independiente del renderer. El contrato
`LayoutProvider` vive en este paquete (`LayoutCapability` en `contracts` es
`never` y no se toca desde este carril).

## Capacidades

Cálculo completo (`compute`), por pasos (`step`), cancelación (`cancel` o
`AbortSignal`) y declaración de `2d`, `3d`, `fixed-nodes` e `incremental`.

La salida `GraphLayout` incluye posiciones, límites (`bounds`) y los
parámetros efectivamente usados.

## Algoritmos

- **circular** — nodos móviles sobre un círculo, ordenados por id.
- **radial** — anillos según distancia BFS a un nodo raíz.
- **hierarchical** — capas topológicas; las aristas de retroceso se ignoran
  para admitir ciclos.
- **grid** — cuadrícula densa, ordenada por id.

Los nodos en `fixedPositions` no se mueven. Con `incremental: true` se
reutilizan las posiciones de `previous` para ids que ya existían.

La misma entrada produce las mismas coordenadas (orden de nodos irrelevante).
Ninguna coordenada es `NaN` ni infinita. Al terminar se emite
`layout:computed` si el provider recibió un `EventBus`.
