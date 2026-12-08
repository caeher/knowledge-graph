# @caeher/knowledge-graph-storage-qdrant

Almacenamiento vectorial en [Qdrant](https://qdrant.tech). Implementa
`VectorStorageProvider` sobre la API REST, sin dependencias adicionales.

```ts
import { createSecretRef } from '@caeher/knowledge-graph-contracts';
import { createQdrantStorage } from '@caeher/knowledge-graph-storage-qdrant';

const vectors = createQdrantStorage({
  url: 'http://localhost:6333',
  apiKey: createSecretRef('QDRANT_API_KEY', () => process.env.QDRANT_API_KEY!),
  numericFields: ['year'],
});
```

## Correspondencia con Qdrant

- **ID.** Qdrant solo admite enteros y UUID. Cada ID se convierte en un UUID
  determinista que incluye el espacio de trabajo, y el original se guarda en el
  payload. Todas las operaciones devuelven el original.
- **Filtros.** Además de los metadatos, el payload guarda `facets`, una lista
  indexada con sus rutas y valores, y `numbers`, con sus números. Así cualquier
  campo se filtra con índice y con la semántica del contrato: una lista no
  coincide con sus elementos y los decimales se comparan por igualdad.
  `numericFields` añade un índice para filtrar por rango.
- **Espacios de trabajo.** Con `workspaceIsolation: 'payload'`, los que usan la
  misma colección y el mismo espacio vectorial comparten una de Qdrant. Con
  `'collection'`, cada uno tiene la suya: conviene si son pocos y grandes. Al
  cambiar la opción hay que usar otro `prefix`.
- **Catálogo.** `<prefix>_catalog` guarda la especificación de cada colección.
- **Escritura.** Se envía en lotes de `batchSize`. `waitForWrites: false` no espera
  la confirmación y retira la capacidad `strong-consistency`.
- **Métrica coseno.** Qdrant normaliza los vectores al guardarlos: al leerlos se
  recupera su dirección, no su longitud.

La clave de API solo se envía en la cabecera `api-key` y se elimina de cualquier
mensaje de error.

## Pruebas

Levantan `qdrant/qdrant` con Testcontainers y se omiten sin Docker. Con
`QDRANT_URL` se usa un servidor existente.
