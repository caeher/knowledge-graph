# @caeher/knowledge-graph-serializer-rdf

Adaptador RDF opcional. Quien no lo instala no recibe dependencias extra: el
paquete solo usa `@caeher/knowledge-graph-graph-model` y no es dependencia de
`serializer-json-ld` ni de `serializer-graphson`.

Formatos: **Turtle** (tripletas) y **N-Quads** (cuádruplas). Cada relación es un
recurso `kg:Relationship` con IRI propia, así que dos aristas paralelas
conservan peso, confianza y procedencia por separado.

## Representación en tripletas

Prefijo `kg:` = `https://knowledge-graph.dev/ns#`.

| Concepto                  | Tripleta                                      |
| ------------------------- | --------------------------------------------- |
| Peso operativo            | `<edge> kg:weight "0.4"^^xsd:double`          |
| Confianza epistémica      | `<edge> kg:confidence "0.9"^^xsd:double`      |
| Procedencia               | `<edge> kg:hasProvenance <edge/provenance/0>` |
| Origen de la evidencia    | `<prov> kg:origin "extracted"`                |
| Proveedor / método        | `kg:provider`, `kg:method`                    |
| Confianza de la evidencia | `<prov> kg:confidence "0.8"^^xsd:double`      |
| Documento y fragmento     | `kg:documentId`, `kg:chunkId`                 |
| Rango de texto            | `kg:textRangeStart`, `kg:textRangeEnd`        |

En Turtle la procedencia vive en el mismo grafo que el resto de tripletas. En
N-Quads cada evidencia se escribe además en un grafo nombrado
`<edge>/provenance/<n>` (o el equivalente para nodos) para no mezclar cuádruplas
de dos relaciones paralelas.
