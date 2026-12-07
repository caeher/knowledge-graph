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

## Dependencias

Depende de `@knowledge-graph/graph-model` solo para tipos JSON en serialización segura.
No importa providers, storage ni adapters (ADR 0001).
