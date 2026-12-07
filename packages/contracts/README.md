# @knowledge-graph/contracts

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
declare module '@knowledge-graph/contracts' {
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

## Dependencias

Depende de `@knowledge-graph/graph-model` solo para tipos JSON en serialización segura.
No importa providers, storage ni adapters (ADR 0001).
