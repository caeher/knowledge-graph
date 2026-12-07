# @knowledge-graph/serializer-graphson

GraphSON compatible con TinkerPop. La versión es **obligatoria** en la
exportación (`1.0`, `2.0` o `3.0`) y viaja en el campo `version` del documento.
Importar un documento sin versión explícita falla.

- `1.0`: vértices y aristas como JSON sin envoltorio `@type`.
- `2.0` y `3.0`: tipos GraphSON (`g:Vertex`, `g:Edge`, `g:Double`, `g:List`,
  `g:Map`, `g:VertexProperty`, `g:Property`).

Cada arista conserva su propio `id` y propiedades (`weight`, `confidence`,
`provenance`), de modo que dos relaciones paralelas no se colapsan. `metadata` y
`communities` se serializan como extensiones del grafo de conocimiento junto a
`vertices` y `edges`.
