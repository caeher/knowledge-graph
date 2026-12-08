# @caeher/knowledge-graph-provider-relationships

Provider `relationship` para el grafo de notas al estilo Obsidian: estructura
`CONTAINS`, wikilinks y enlaces Markdown `REFERENCES`, etiquetas y entidades
`MENTIONS`, nodos pendientes y backlinks a partir de las relaciones entrantes.

## Uso

```ts
import { createStructuralRelationshipProvider } from '@caeher/knowledge-graph-provider-relationships';

const relationships = createStructuralRelationshipProvider({
  workspaceId: 'vault',
});

await relationships.catalog.register({
  id: 'alpha',
  path: 'alpha.md',
  title: 'Alpha',
});

const result = await relationships.extract(
  {
    documentId: 'alpha',
    chunkId: 'chunk-0',
    text,
    chunkRange: { start: 0, end: text.length },
    parsed,
    path: 'alpha.md',
    title: 'Alpha',
  },
  ctx,
);
```

Los backlinks se leen con `graph.backlinks(id)`: recorre `REFERENCES` de entrada
y no guarda aristas inversas. Un enlace a una nota que aún no existe reutiliza el
mismo identificador cuando esa nota se crea después, sin reprocesar el resto.

Los destinos ambiguos (mismo título o alias en varias notas) se informan y no se
resuelven al azar.

## Coocurrencia y reglas

`createCooccurrenceRelationshipProvider` pondera pares con NPMI para que un
término presente en todos los documentos no domine, y acota los pares evaluados
por fragmento. `createRulesRelationshipProvider` acepta reglas declarativas
(tipos, patrones, propiedades) o funciones, sin modificar el núcleo.

## Similitud semántica

`createSemanticSimilarityRelationshipProvider` consulta los K vecinos en un
`VectorStorageProvider` de búsqueda exacta, agrega similitud de chunks a
documentos (`SIMILAR_TO` no dirigida) y conserva los chunks y el modelo que la
justifican. El coste es lineal en K, no en el cuadrado de elementos.

## Extracción LLM

`createLlmRelationshipProvider` limita las relaciones a las entidades detectadas
y a los tipos permitidos, exige una cita presente en el chunk y marca el
resultado como no verificado. El modo abierto propone tipos nuevos pendientes de
aceptación. Las pruebas usan respuestas grabadas (alucinación e inyección).
