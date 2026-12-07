# Protocolo HTTP Knowledge Graph Extraction (KGE) v1

Este documento describe el contrato que debe implementar un servicio remoto (por ejemplo en
Python con spaCy, KeyBERT o Sentence Transformers) para integrarse con
`@knowledge-graph/provider-http`.

## Identificación

| Campo                       | Valor                        |
| --------------------------- | ---------------------------- |
| Identificador (`protocol`)  | `knowledge-graph-extraction` |
| Versión (`protocolVersion`) | SemVer, actualmente `1.0.0`  |
| Prefijo de rutas            | `/kge/v1/`                   |

El cliente comprueba en `initialize` que el `protocolVersion` remoto tenga la **misma major**
y **minor/patch ≥** a la versión que implementa.

## Descriptor de capacidades

`GET /kge/v1/descriptor`

Respuesta `200` (`application/json`):

```json
{
  "protocol": "knowledge-graph-extraction",
  "protocolVersion": "1.0.0",
  "serviceVersion": "0.1.0",
  "operations": [
    "entities.extract",
    "keywords.extract",
    "embeddings.embed",
    "relationships.extract",
    "communities.detect",
    "analytics.run"
  ],
  "entity": {
    "methods": ["rules"],
    "allowedTypes": [
      "person",
      "organization",
      "location",
      "technology",
      "concept"
    ]
  },
  "keyword": {
    "methods": ["yake", "tf-idf"],
    "maxKeywords": 64
  },
  "embedding": {
    "model": "sentence-transformers/all-MiniLM-L6-v2",
    "dimensions": 384,
    "normalization": "none",
    "maxBatchSize": 16
  }
}
```

Los bloques `entity`, `keyword` y `embedding` son opcionales si el servicio no expone esa
categoría; la operación correspondiente no debe figurar en `operations`.

## Errores

Códigos HTTP habituales (`400`, `401`, `404`, `408`, `429`, `5xx`). Cuerpo JSON:

```json
{
  "error": {
    "code": "validation_error",
    "message": "Resumen legible",
    "fields": [{ "path": "text", "reason": "Campo obligatorio." }]
  }
}
```

`validation_error` se mapea a errores de validación del cliente. Otros códigos en `error.code`
son informativos.

## Entidades (`entities.extract`)

`POST /kge/v1/entities/extract`

Cuerpo:

```json
{
  "documentId": "doc-1",
  "chunkId": "chunk-0",
  "text": "Microsoft opera en Madrid.",
  "chunkRange": { "start": 0, "end": 28 },
  "schema": { "allowedTypes": ["organization", "location"] },
  "model": "es_core_news_md"
}
```

Respuesta:

```json
{
  "documentId": "doc-1",
  "chunkId": "chunk-0",
  "mentions": [
    {
      "text": "Microsoft",
      "type": "organization",
      "confidence": 0.92,
      "range": { "start": 0, "end": 9 },
      "method": "rules",
      "canonical": "Microsoft"
    }
  ]
}
```

- `range`: intervalo UTF-16 semiabierto relativo a `text`.
- `method`: `dictionary` \| `rules` \| `llm` (spaCy suele usar `rules`).
- `confidence`: número en `[0, 1]`.

## Keywords (`keywords.extract`)

`POST /kge/v1/keywords/extract`

```json
{
  "documentId": "doc-1",
  "source": "Texto completo del documento…",
  "language": "es",
  "model": "paraphrase-multilingual-MiniLM-L12-v2",
  "options": {
    "maxKeywords": 16,
    "minScore": 0.05,
    "method": "yake"
  }
}
```

Respuesta:

```json
{
  "documentId": "doc-1",
  "language": "es",
  "method": "yake",
  "keywords": [
    {
      "canonical": "grafo",
      "score": 0.81,
      "method": "yake",
      "appearances": [
        { "surface": "grafos", "range": { "start": 12, "end": 18 } }
      ]
    }
  ]
}
```

KeyBERT se expone con `method: "yake"` en el wire format (extracción por documento sin corpus).

## Embeddings (`embeddings.embed`)

`POST /kge/v1/embeddings/embed`

```json
{
  "model": "sentence-transformers/all-MiniLM-L6-v2",
  "items": [
    { "text": "passage: documento", "kind": "document" },
    { "text": "query: pregunta", "kind": "query" }
  ]
}
```

Respuesta:

```json
{
  "model": "sentence-transformers/all-MiniLM-L6-v2",
  "vectors": [
    [0.01, -0.02],
    [0.03, 0.01]
  ]
}
```

`vectors[i]` corresponde a `items[i]`. La dimensión debe coincidir con `embedding.dimensions`
del descriptor.

## Operaciones reservadas (v1)

Rutas documentadas para fases posteriores; pueden responder `501` hasta implementarse:

- `POST /kge/v1/relationships/extract`
- `POST /kge/v1/communities/detect`
- `POST /kge/v1/analytics/run`

## Transporte

- `Content-Type: application/json` en peticiones con cuerpo.
- Autenticación opcional: `Authorization: Bearer <token>`.
- Compresión opcional: `Content-Encoding: gzip` en petición y/o respuesta; el cliente puede
  enviar `Accept-Encoding: gzip`.
- Respetar `AbortSignal` / cierre de conexión como cancelación.

## Implementación de referencia

El paquete incluye `startKgeReferenceServer` en TypeScript únicamente para pruebas del cliente;
no sustituye un servicio Python en producción.
