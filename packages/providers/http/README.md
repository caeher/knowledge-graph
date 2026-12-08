# `@caeher/knowledge-graph-provider-http`

Clientes TypeScript para el protocolo HTTP **Knowledge Graph Extraction (KGE)** que conecta
servicios remotos (spaCy, KeyBERT, Sentence Transformers, etc.) sin empaquetar Python en la
librería ([ADR 0006](../../../docs/adr/0006-language.md)).

## Uso

```ts
import {
  createSpacyEntityProvider,
  createKeyBERTKeywordProvider,
  createSentenceTransformerEmbeddingProvider,
} from '@caeher/knowledge-graph-provider-http';

const entities = createSpacyEntityProvider({
  baseUrl: 'http://127.0.0.1:8000',
  allowPrivateAddresses: true,
});

const keywords = createKeyBERTKeywordProvider({
  baseUrl: 'http://127.0.0.1:8000',
  allowPrivateAddresses: true,
});

const embeddings = createSentenceTransformerEmbeddingProvider({
  baseUrl: 'http://127.0.0.1:8000',
  allowPrivateAddresses: true,
  embeddingVectorSpace: {
    model: 'sentence-transformers/all-MiniLM-L6-v2',
    dimensions: 384,
    normalization: 'none',
  },
});
```

Cada cliente negocia versión y operaciones soportadas mediante `GET /kge/v1/descriptor` en
`initialize` (o en la primera llamada, con `skipInitialize`). Las respuestas JSON se validan antes de mapearse a los contratos de
`@caeher/knowledge-graph-contracts`.

## Documentación del protocolo

- Contrato en español para implementadores del servicio Python:
  [docs/protocolo-http.md](./docs/protocolo-http.md)
- Especificación OpenAPI: [openapi/kge-v1.openapi.yaml](./openapi/kge-v1.openapi.yaml)

## Servidor de referencia

`startKgeReferenceServer` (TypeScript, sin red externa) simula un backend compatible para
pruebas locales. No forma parte del camino de producción.

## Transporte

- `fetch` inyectable (pruebas y entornos sin `globalThis.fetch`).
- Cabeceras personalizadas y `Authorization: Bearer` vía `SecretRef`.
- Compresión opcional: `acceptCompressedResponses`, `compressRequestBodies`.
- Guardas SSRF reutilizadas desde `@caeher/knowledge-graph-provider-source-web` (`allowPrivateAddresses`
  solo para desarrollo).
