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
