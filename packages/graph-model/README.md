# @knowledge-graph/graph-model

Modelo de dominio del grafo de conocimiento: nodos, relaciones, procedencia y snapshots.
Sin dependencias en tiempo de ejecución; tipos y utilidades puras aptas para navegador y Node.

## Conceptos

- **Peso (`weight`)**: intensidad operativa (layout, ranking). Independiente de la confianza.
- **Confianza (`confidence`)**: certeza epistémica en el rango `[0, 1]` en aristas y, de forma opcional, en cada evidencia de procedencia.
- **Procedencia**: lista de evidencias (`Provenance`); una misma entidad puede combinar orígenes distintos.
- **Multigrafo**: varias aristas entre los mismos nodos si el `id` o el `type` expresan relaciones distintas.

## Esquema

La versión del esquema vive en `GraphMetadata.schemaVersion` (`GRAPH_MODEL_SCHEMA_VERSION`).

## Registro de tipos

`createGraphTypeRegistry()` incluye los tipos de nodo (minúsculas) y de relación (`UPPER_SNAKE_CASE`)
predefinidos en la issue del núcleo. Las aplicaciones pueden registrar tipos adicionales con
`registerNodeType` y `registerEdgeType`; registrar el mismo identificador con una definición distinta
lanza `GraphTypeRegistryError`.

Por defecto el registro opera en **modo abierto** y acepta `type` no registrados (por ejemplo `language`
o `WRITTEN_IN`). Con `{ strict: true }` solo se admiten tipos presentes en el mapa. Las relaciones pueden
declarar tipos de origen y destino permitidos; `assertValidEdge` valida los extremos contra el contexto
de nodos y rechaza la arista con un mensaje explícito si no coincide.
