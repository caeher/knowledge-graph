# @caeher/knowledge-graph-contracts

Errores estandarizados, validación de entradas compatible con Standard Schema y utilidades
de configuración compartidas por el núcleo y los providers. Sin dependencias en drivers
concretos; isomórfico (navegador y Node).

## Errores

`KnowledgeGraphError` expone `code`, `retryable`, `cause` y `context` opcional. Los códigos
estables son: `validation`, `configuration`, `provider`, `timeout`, `cancelled`,
`unsupported_capability`, `conflict` y `not_found`.

Las subclases (`KnowledgeGraphValidationError`, etc.) fijan el código correspondiente.
`KnowledgeGraphValidationError` incluye `issues` con `path` y `reason` por campo.

`JSON.stringify(error)` conserva `code` y el resto de campos serializables mediante
`toJSON()`.

## Validación (Standard Schema)

El tipo `StandardSchema` implementa el contrato mínimo v1 (`~standard.validate`). Use
`parseStandardSchema` / `parseStandardSchemaSync` para obtener el valor tipado o lanzar
`KnowledgeGraphValidationError` con rutas y motivos normalizados.

## Límites configurables

`KnowledgeGraphLimits` define `maxDocumentBytes`, `maxPropertyLength` y `maxBatchItems`.
`DEFAULT_KNOWLEDGE_GRAPH_LIMITS` aplica valores por defecto; `normalizeKnowledgeGraphLimits`
valida overrides positivos. Las funciones `assert*WithinLimit` lanzan errores de validación
con rutas explícitas.

## Secretos

`createSecretRef(id, resolve)` representa credenciales resueltas en runtime. Las funciones
`serializeForJson` y `stringifyForJson` omiten `resolve`, sustituyen claves sensibles
(`apiKey`, `token`, etc.) y nunca incluyen el valor resuelto en errores ni contexto
serializado.

## Logging y trazas

`Logger` define niveles, campos estructurados y loggers hijos; `LogLevelFilter`
incluye `silent`. `serializeForLog` aplica la misma redacción de secretos y, por defecto,
oculta contenido documental (`content`, `text`, `body`, etc.) salvo `includeDocumentContent`.

`Tracer`, `Span` y `SpanContext` siguen la forma habitual de OpenTelemetry (atributos,
estado, `recordException`) sin importar SDKs de terceros.

`ProviderLogger` es el subconjunto de `Logger` inyectado en `ProviderContext` y
`ProcessingContext` junto con `executionId`.

## Providers (contrato base)

`Provider` expone `name`, `version`, `kind`, `capabilities`, `execution` (`local` |
`remote`) y los ganchos opcionales `initialize`, `healthCheck` y `dispose`.

`ProviderContext` inyecta `logger`, emisor de eventos (`events`) y resolución de otros
providers (`providers`). `ProcessingContext` añade `signal`, `workspace`, `executionId` y
`logger` por ejecución.

El mapa `ProviderCategoryCapabilityMap` enumera las categorías integradas (source, parser,
chunking, llm, graph-storage, etc.). Para registrar una categoría nueva sin editar este
paquete, amplíe `ProviderCategoryCapabilityMapAugmentation` mediante augmentación de
módulo:

```ts
declare module '@caeher/knowledge-graph-contracts' {
  interface ProviderCategoryCapabilityMapAugmentation {
    readonly 'my-category': 'cap-a' | 'cap-b';
  }
}
```

Use `supports(provider, capability)` antes de operaciones opcionales y
`assertCapability()` para fallar con `KnowledgeGraphUnsupportedCapabilityError` cuando la
capacidad no está declarada.

Los estados de ciclo de vida exportados son: `registered`, `initializing`, `ready`, `failed`
y `disposed`.

Los providers `embedding` pueden declarar `embeddingVectorSpace` (`model`, `dimensions`,
`normalization`) para cadenas de fallback intercambiables. `assertEmbeddingVectorSpacesCompatible`
falla en tiempo de configuración si los espacios no coinciden.

## Límites de invocación y Retry-After

`ProviderInvocationLimits` describe `maxConcurrent`, `requestsPerMinute`, `tokensPerMinute` y
`maxBatchSize` (por defecto alineado con `maxBatchItems`). `readRetryAfterMs` lee el intervalo
sugerido desde el `context` de un error; `createRateLimitProviderError` marca un 429 como
`retryable` con `retryAfterMs`.

## Parsers de código (`CodeParserProvider`)

Contrato portable para extraer **símbolos**, **referencias** y **rangos** de un
archivo o de un repositorio (`file`, `module`, `class`, `interface`, `function`,
`method`). Las relaciones son `DEFINES`, `IMPORTS`, `EXTENDS`, `IMPLEMENTS`,
`CALLS` y `DEPENDS_ON`. Capacidades: `partial-parse`, `import-resolution`,
`call-resolution` y `multi-language`.

`parseRepository()` resuelve importaciones relativas, alias de `tsconfig` y
reexportaciones. Las llamadas o herencias que no puedan resolverse con certeza
quedan sin `targetId`: no se asignan por coincidencia de nombre.

Implementación de referencia en `@caeher/knowledge-graph-provider-tree-sitter`.

## Parsers documentales (`DocumentParserProvider`)

Contrato para convertir texto fuente en {@link ParsedDocument}: bloques con rangos sobre el
original, jerarquía de secciones, enlaces (Markdown y wikilinks), etiquetas `#tema/subtema` y
metadatos de frontmatter. `canParse()` y `parse()` reciben tipo MIME, extensión y origen;
`selectDocumentParser()` elige un provider registrado por nombre explícito, MIME o extensión.

## Fuentes documentales (`SourceProvider`)

Contrato portable para listar y leer documentos de origen (carpetas, APIs, etc.). `list()` expone
un iterador asíncrono perezoso; `read()` materializa contenido, tipo MIME, huella y fecha de
modificación. La ingesta del núcleo (`graph.ingest`) acepta documentos inline, listas, iteradores
o un provider `source` registrado por nombre y persiste metadatos mediante `GraphStorageProvider`.

## Almacenamiento de grafo (`GraphStorageProvider`)

Contrato portable para persistir nodos, aristas, comunidades, metadatos de documentos y
métricas sin acoplar SQL, Cypher ni motores concretos. Todas las operaciones reciben
`ProcessingContext` para aislar datos por `workspace.root`.

- Operaciones por lotes: upsert, lectura, eliminación, conteos, listados paginados por
  cursor e iteradores asíncronos.
- Consultas: vecinos, recorrido (`traverse`), filtros sobre `properties`, `metadata` o
  `content` mediante `GraphStorageFilter`.
- Capacidades declaradas (`GraphStorageCapability`): `transactions`, `native-traversal`,
  `full-text-search`, `durable`, `strong-consistency` y `cascade-delete`.
- `beginTransaction` y `searchText` exigen la capacidad correspondiente; de lo contrario
  lanzan `KnowledgeGraphUnsupportedCapabilityError`.

El contrato se comprueba con `testProvider('graph-storage', …)` de
`@caeher/knowledge-graph-testing`,
no en este paquete, para mantener `contracts` libre de dependencias de prueba pesadas.

## Almacenamiento vectorial (`VectorStorageProvider`)

Contrato portable para colecciones de embeddings sin acoplar pgvector, Qdrant ni otros motores.
Cada colección fija `model`, `dimensions`, `metric` (`cosine`, `dot`, `euclidean`) y
`normalization`. Todas las operaciones reciben `ProcessingContext` para aislar datos por
`workspace.root`.

- Operaciones: `ensureCollection`, `upsert`, `get`, `query`, `delete`, `deleteByFilter`,
  `count`, `list` y `dropCollection`.
- Filtros portables sobre metadatos (`VectorFilter`): `eq`, `ne`, `in`, comparaciones
  numéricas, `exists`, `and`, `or` y `not`. `matchesVectorStorageFilter` evalúa el
  predicado en memoria cuando el motor no filtra nativamente.
- `vectorStorageLimits` declara métricas admitidas, operadores de filtro y dimensión máxima;
  `assertVectorStorageFilterSupported` y `assertVectorStorageMetricSupported` fallan con
  `KnowledgeGraphUnsupportedCapabilityError` si el motor no admite la operación (nunca se
  ignora en silencio).
- Los resultados de `query` exponen `score` normalizado: mayor significa más similar (coseno
  en `[-1, 1]`, producto punto sin transformar, euclidiana `1 / (1 + d)`). Use
  `vectorSimilarityScore` para alinear implementaciones y pruebas.
- Capacidades declaradas (`VectorStorageCapability`): `approximate-search`, `exact-search`,
  `pre-filter`, `post-filter` y `strong-consistency`.

El contrato se comprueba con `testProvider('vector-storage', …)` de
`@caeher/knowledge-graph-testing`.

## Embeddings (`EmbeddingProvider`)

Contrato portable para generar vectores sin acoplar OpenAI, Ollama u otros SDK.

- Operación: `embed` con lotes de textos etiquetados como `document` o `query`.
- `embeddingVectorSpace` describe modelo, dimensión y normalización; una colección
  vectorial por espacio mediante {@link deriveEmbeddingCollectionName}.
- `maxBatchSize` limita el tamaño de lote; {@link buildEmbeddingResultCacheKey}
  permite reutilizar vectores por contenido.
- {@link createDeterministicEmbeddingProvider} ofrece embeddings deterministas para
  pruebas sin red.

El contrato se comprueba con `testProvider('embedding', …)` de
`@caeher/knowledge-graph-testing`.

## Modelos de lenguaje (`LlmProvider`)

Contrato portable para generación, streaming opcional, salida estructurada y métricas de
tokens sin acoplar OpenAI, Ollama u otros SDK.

- Operaciones: `generate`, `generateStream` (si declara `streaming`) y
  `generateStructured` (si declara `structured_output`).
- Salida estructurada: modo `json_schema` nativo del proveedor o modo `instructions` con
  validación mediante {@link StandardSchema}.
- {@link renderDelimitedDocumentMessages} y {@link wrapUntrustedDocumentContent} separan
  instrucciones fijas del contenido documental delimitado (mitigación estructural frente a
  prompt injection; no sustituye validación de esquema ni citas).
- {@link buildLlmResultCacheKey} incluye la versión del prompt en el material hasheado.
- {@link LlmInvocationBudgetTracker} limita llamadas y tokens por ejecución.
- {@link createRecordedLlmProvider} ofrece respuestas grabadas deterministas para pruebas.

El núcleo expone {@link invokeStructuredLlm} en `@caeher/knowledge-graph-core` para validar,
reintentar reparaciones acotadas y rechazar evidencia no presente en el texto fuente antes
de devolver un valor al pipeline.

## Entidades (`EntityProvider`)

Contrato portable para menciones con tipo, confianza, rango en el chunk y procedencia
(provider + método).

- Operación: `extract` sobre el texto de un chunk con {@link EntityExtractionSchema} opcional.
- Tipos admitidos: `person`, `organization`, `location`, `technology`, `concept`.
- Capacidades declaradas (`EntityCapability`): `dictionary`, `rules`, `llm` y `composite`.

Las implementaciones viven en `@caeher/knowledge-graph-provider-entities`.

## Relaciones (`RelationshipProvider`)

Contrato portable para relaciones con tipo, confianza, peso opcional, similitud
opcional y procedencia documental (provider + método + chunk).

- Operación: `extract` sobre el texto de un chunk con entidades opcionales y
  {@link ExtractRelationshipsOptions.allowedTypes}.
- Capacidades declaradas (`RelationshipCapability`): `dictionary`, `rules`,
  `llm`, `structural` y `composite`.

El motor de consolidación, umbrales y poda vive en `@caeher/knowledge-graph-core`
(`createRelationshipEngine`, `createRelationshipExtractionStage`).

## Análisis (`AnalyticsProvider`)

Contrato portable para métricas de centralidad y resultados por nodo como
anotaciones separadas del modelo (`properties`).

- Operación: `run` sobre un subgrafo (`nodes`, `edges`) y una lista de métricas
  tipadas (`AnalyticsMetricRequest`).
- Capacidades: `degree`, `pagerank`, `betweenness`, `betweenness-sampling`,
  `closeness`, `eigenvector`.

Implementación de referencia en `@caeher/knowledge-graph-provider-analytics`.

## Comunidades (`CommunityProvider`)

Contrato portable para particionar un grafo por densidades de relación, sin
coordenadas de layout.

- Operación: `detect` sobre un subgrafo (`nodes`, `edges`) con
  {@link CommunityDetectionOptions} (`algorithm`, `resolution`, `seed`,
  pesos, tipos de relación y modo de componentes).
- Capacidades: `louvain`, `leiden`, `label-propagation`, `connected-components`,
  `girvan-newman`. Leiden admite `qualityFunction` `modularity` o `cpm`;
  Girvan-Newman exige `maxCommunities`. El núcleo puede nombrar comunidades con
  `naming: 'keywords'` o `'llm'`.
- El resultado incluye asignación, métricas opcionales, jerarquía opcional
  (`parentId`, `level`), parámetros usados y huella del grafo.

Implementación de referencia en `@caeher/knowledge-graph-provider-communities`.
El núcleo expone `graph.detectCommunities()` para persistir la partición y
emitir `community:detected`.

## Caché (`CacheProvider`)

Contrato portable para reutilizar resultados costosos (embeddings, extracciones LLM, etc.)
sin acoplar Redis ni otros motores. Todas las operaciones reciben `ProcessingContext` para
aislar datos por `workspace.root`.

- Operaciones: `get`, `set`, `getMany`, `setMany`, `delete` e `invalidateByTags`.
- Opciones de escritura: `ttlMs`, `tags` de invalidación, `namespace` y tamaño aproximado
  para políticas LRU por memoria.
- Capacidades declaradas (`CacheCapability`): `ttl` y `namespaces`.
- `cacheGetOrCompute` deduplica peticiones concurrentes con la misma clave y degrada a
  recomputo (con registro) si la caché falla al leer o escribir.

El contrato se comprueba con `testProvider('cache', …)` de
`@caeher/knowledge-graph-testing`.

## Dependencias

Depende de `@caeher/knowledge-graph-graph-model` solo para tipos JSON en serialización segura.
No importa providers, storage ni adapters (ADR 0001).
