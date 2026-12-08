# @caeher/knowledge-graph-storage-neo4j

Persistencia de grafos en Neo4j. Implementa `GraphStorageProvider` de
`@caeher/knowledge-graph-contracts` sin exponer Cypher en la API pública.

## Características

- Nodos con etiqueta común `KgNode` más una etiqueta por `type` del modelo;
  relaciones con el tipo del modelo. Etiquetas y tipos se pasan como parámetros
  dinámicos (`:$($type)`), no se interpolan en el texto Cypher.
- Propiedades anidadas serializadas a JSON (`propertiesJson` / `metadataJson`) y
  escalares aplanados para filtros en el servidor. Neo4j no admite mapas
  anidados como valores de propiedad.
- Relaciones no dirigidas almacenadas con dirección estructural y propiedad
  `directed`. Los vecinos y recorridos respetan esa bandera.
- Restricciones e índices (unicidad por espacio de trabajo, tipo, texto) al
  inicializar.
- Filtros, listados y recorridos de varios niveles compilados a Cypher
  parametrizado.

## Uso

```ts
import { createNeo4jGraphStorage } from '@caeher/knowledge-graph-storage-neo4j';

const graph = createNeo4jGraphStorage({
  uri: process.env.NEO4J_URI,
  username: process.env.NEO4J_USERNAME,
  password: process.env.NEO4J_PASSWORD,
});
await graph.upsertNodes(nodes, ctx);
await graph.dispose?.();
```

Para reutilizar un driver de la aplicación:

```ts
const graph = createNeo4jGraphStorage({ driver, database: 'neo4j' });
```

Los espacios de trabajo (`ctx.workspace.root`) se aíslan con la propiedad
`workspace`.

## Pruebas

Las pruebas de integración levantan Neo4j 5.26 con Testcontainers. Si Docker no
está disponible, esas suites se omiten (documentado en el resultado de Vitest).
Se puede apuntar a una instancia existente con `NEO4J_URI`, `NEO4J_USERNAME` y
`NEO4J_PASSWORD`.

Las pruebas del paquete ejecutan `defineGraphStorageConformanceSuite` y cubren
inyección en tipos personalizados, multigrafos, recorridos en el servidor y la
ausencia de concatenación Cypher. No forma parte del grafo núcleo (ADR 0001):
`core` y `contracts` no deben importar este paquete.
