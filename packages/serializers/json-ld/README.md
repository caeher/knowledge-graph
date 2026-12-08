# @caeher/knowledge-graph-serializer-json-ld

Serializa un `GraphSnapshot` a JSON-LD 1.1 con `@context` configurable y
correspondencia de tipos de nodo y relación a vocabularios (schema.org, SKOS,
PROV, RDF Schema).

## Contexto

El documento embebido usa `https://knowledge-graph.dev/ns#` como vocabulario
propio. Quien exporta puede pasar `context` y `typeVocabulary`. El contexto por
defecto es un objeto local: **importar no descarga URLs remotas**. Un `@context`
que sea `http(s)://...` lanza `RemoteJsonLdContextError` salvo que se pase
`fetchRemoteContexts: true` y un `documentLoader` explícito. El adaptador nunca
llama a `fetch`.

## Peso, confianza y procedencia

Cada relación es un recurso propio (`kg:Relationship`) con `@id` estable. Dos
aristas paralelas entre los mismos nodos no se fusionan:

| Campo del modelo | Término JSON-LD / IRI                                  |
| ---------------- | ------------------------------------------------------ |
| `weight`         | `kg:weight` (`https://knowledge-graph.dev/ns#weight`)  |
| `confidence`     | `kg:confidence`                                        |
| `provenance[]`   | nodos `kg:Provenance` enlazados con `kg:hasProvenance` |

La procedencia conserva `origin`, `provider`, `method`, `confidence`,
`documentId`, `chunkId` y el rango de texto.
