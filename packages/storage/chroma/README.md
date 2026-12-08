# @caeher/knowledge-graph-storage-chroma

Almacenamiento vectorial en [Chroma](https://www.trychroma.com) 1.x. Implementa
`VectorStorageProvider` sobre la API REST v2, sin dependencias adicionales.

```ts
import { createChromaStorage } from '@caeher/knowledge-graph-storage-chroma';

const vectors = createChromaStorage({ url: 'http://localhost:8000' });
```

Los embeddings los genera siempre la librería: las colecciones se crean sin la
función de embeddings de Chroma y nunca se le envían textos para calcularlos.

## Correspondencia con Chroma

- **Colecciones.** Una por colección y espacio de trabajo. Su especificación se
  guarda en los metadatos de la propia colección.
- **Metadatos.** Chroma solo admite valores escalares. El original se conserva
  como JSON en `json` y se restaura al leer. Cada valor filtrable se guarda además
  como `v:<ruta>` y, si es un número, como `n:<ruta>` y `k:<ruta>`.
- **Filtros.** Se admiten `eq`, `ne`, `in`, `gt`, `gte`, `lt` y `lte`, combinados
  con `and`, `or` y `not`. `exists` no se admite y produce un error de capacidad.
- **Score.** Se calcula a partir de las distancias de Chroma: `1 - cos`, `1 - dot`
  y la euclidiana al cuadrado.
- **Lotes.** `batchSize` se reduce al máximo que anuncie el servidor.
- **Listados.** El cursor es una posición: borrar registros entre dos páginas
  puede omitir otros.

`count` con filtro y `deleteByFilter` recorren los ID coincidentes, porque Chroma
no ofrece un recuento filtrado.

## Pruebas

Levantan `chromadb/chroma` con Testcontainers y se omiten sin Docker. Con
`CHROMA_URL` se usa un servidor existente.
