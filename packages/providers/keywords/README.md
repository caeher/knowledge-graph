# @caeher/knowledge-graph-provider-keywords

Extracción local de términos relevantes con **TF-IDF** (corpus incremental) y **YAKE**
(documento aislado), stopwords en español e inglés, filtrado configurable y rangos de
aparición en el texto fuente.

## Uso

```ts
import { createKeywordProvider } from '@caeher/knowledge-graph-provider-keywords';

const keywords = createKeywordProvider({ defaultMethod: 'yake' });

const result = await keywords.extract(
  {
    documentId: 'doc-1',
    source: 'Los grafos de conocimiento representan entidades y relaciones.',
    language: 'es',
  },
  ctx,
  { maxKeywords: 16, method: 'yake' },
);
```

### TF-IDF incremental

Registre documentos en el corpus compartido del provider y elimínelos sin reindexar todo:

```ts
keywords.registerDocument('doc-a', textoA, 'es');
keywords.registerDocument('doc-b', textoB, 'es');
await keywords.extract({ documentId: 'doc-a', source: textoA }, ctx, {
  method: 'tf-idf',
  registerInCorpus: false,
});
keywords.unregisterDocument('doc-b');
```

## Pipeline

```ts
import { createKeywordStage } from '@caeher/knowledge-graph-provider-keywords';

const stage = createKeywordStage({ defaultMethod: 'tf-idf', maxKeywords: 24 });
```

La etapa `keywords` depende de `normalize` y expone `keywords` en la bolsa de salida.

## Filtros

- `maxKeywords`: tope estricto por documento.
- `minScore`: puntuación normalizada mínima (`0..1`).
- `minFrequency`, `minTermLength`, `maxTermLength`, `maxNgram`.
- `maxCorpusDocumentFrequencyRatio`: descarta términos demasiado frecuentes en el corpus
  (solo TF-IDF).

Las variantes de mayúsculas, acentos y plurales simples se agrupan en `canonical`.
