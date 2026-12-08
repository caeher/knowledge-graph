# @caeher/knowledge-graph-serializer-graphson

GraphSON compatible con TinkerPop. La versión es **obligatoria** en la
exportación (`1.0`, `2.0` o `3.0`) y viaja en el campo `version` del documento.
Importar un documento sin versión explícita falla.

- `1.0`: vértices y aristas como JSON sin envoltorio `@type`; cada propiedad de
  vértice es una lista de `{ id, value }`.
- `2.0` y `3.0`: tipos GraphSON (`g:Vertex`, `g:Edge`, `g:Double`,
  `g:VertexProperty`, `g:Property`). `g:List` y `g:Map` sólo existen en `3.0`.

El documento agrupa listas de vértices y aristas. No es el formato de lista de
adyacencia por líneas que lee `g.io()`.

Cada arista conserva su propio `id` y propiedades (`weight`, `confidence`,
`provenance`), de modo que dos relaciones paralelas no se colapsan. `metadata` y
`communities` se serializan como extensiones del grafo de conocimiento junto a
`vertices` y `edges`.
