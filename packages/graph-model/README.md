# @caeher/knowledge-graph-graph-model

Modelo de dominio del grafo de conocimiento: nodos, relaciones, procedencia y snapshots.
Sin dependencias en tiempo de ejecución; tipos y utilidades puras aptas para navegador y Node.

## Conceptos

- **Peso (`weight`)**: intensidad operativa (layout, ranking). Independiente de la confianza.
- **Confianza (`confidence`)**: certeza epistémica en el rango `[0, 1]` en aristas y, de forma opcional, en cada evidencia de procedencia.
- **Procedencia**: lista de evidencias (`Provenance`); una misma entidad puede combinar orígenes distintos.
- **Multigrafo**: varias aristas entre los mismos nodos si el `id` o el `type` expresan relaciones distintas.

## Esquema

La versión del esquema vive en `GraphMetadata.schemaVersion` (`GRAPH_MODEL_SCHEMA_VERSION`).

## Identidad determinista

Funciones puras para idempotencia e ingesta incremental (ADR 0004). Los IDs son SHA-256 en
hexadecimal de una carga JSON canónica (`serializeCanonicalJson` ordena claves de objetos).

- `normalizeCanonicalKey`: NFKC, mayúsculas y espacios colapsados; distingue claves como `C++` y `C#`.
- `deriveNodeId`: espacio de trabajo, tipo y clave canónica.
- `deriveEdgeId`: extremos, tipo y discriminador opcional; en aristas no dirigidas se ordenan los extremos.
- `deriveChunkId`: documento, contenido y número de aparición (sin posición absoluta en el texto).
- `hashContent` / `hashConfig`: huellas sobre JSON canónico con marcas de esquema distintas.

El digest usa `globalThis.crypto.subtle` (Web Crypto), válido en navegador y Node.js 20+ sin APIs
solo de servidor en la exportación pública.

## Registro de tipos

`createGraphTypeRegistry()` incluye los tipos de nodo (minúsculas) y de relación (`UPPER_SNAKE_CASE`)
predefinidos en la issue del núcleo. Las aplicaciones pueden registrar tipos adicionales con
`registerNodeType` y `registerEdgeType`; registrar el mismo identificador con una definición distinta
lanza `GraphTypeRegistryError`.

Por defecto el registro opera en **modo abierto** y acepta `type` no registrados (por ejemplo `language`
o `WRITTEN_IN`). Con `{ strict: true }` solo se admiten tipos presentes en el mapa. Las relaciones pueden
declarar tipos de origen y destino permitidos; `assertValidEdge` valida los extremos contra el contexto
de nodos y rechaza la arista con un mensaje explícito si no coincide.
