# @caeher/knowledge-graph-provider-transformers

`EmbeddingProvider` local basado en [Transformers.js](https://huggingface.co/docs/transformers.js)
(`@huggingface/transformers`) para modelos tipo Sentence Transformers en Node.js o navegador.

## Uso con runtime inyectado (recomendado en pruebas)

```ts
import { createTransformersEmbeddingProvider } from '@caeher/knowledge-graph-provider-transformers';

const embedding = createTransformersEmbeddingProvider({
  embeddingVectorSpace: {
    model: 'Xenova/all-MiniLM-L6-v2',
    dimensions: 384,
    normalization: 'l2',
  },
  runtime: myRuntime,
  allowModelDownload: false,
});
```

## Uso con descarga explícita del modelo

```ts
import {
  createTransformersEmbeddingProvider,
  createTransformersJsEmbeddingRuntime,
} from '@caeher/knowledge-graph-provider-transformers';

const model = 'Xenova/all-MiniLM-L6-v2';
const runtime = await createTransformersJsEmbeddingRuntime({
  model,
  allowModelDownload: true,
});

const embedding = createTransformersEmbeddingProvider({
  embeddingVectorSpace: {
    model,
    dimensions: 384,
    normalization: 'l2',
  },
  runtime,
  allowModelDownload: true,
  documentPrefix: '',
  queryPrefix: '',
});
```

`allowModelDownload` es `false` por defecto: sin runtime inyectado, `embed` falla hasta que
habilite la descarga o llame a `createTransformersJsEmbeddingRuntime` con `allowModelDownload:
true`.

## Pruebas

Las pruebas de CI usan un runtime stub; no descargan pesos de Hugging Face.
