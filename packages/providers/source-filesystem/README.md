# @caeher/knowledge-graph-provider-source-filesystem

Provider `source` para leer documentos desde una carpeta local (Node.js). Soporta patrones de
inclusión y exclusión, respeta `.gitignore` y detecta la codificación de texto antes de exponer el
contenido como UTF-8.

## Uso

```ts
import { createKnowledgeGraph } from '@caeher/knowledge-graph';
import { createFilesystemSourceProvider } from '@caeher/knowledge-graph-provider-source-filesystem';

const filesystem = createFilesystemSourceProvider({
  rootDirectory: '/ruta/a/vault',
  include: ['**/*.md'],
});

const graph = createKnowledgeGraph({
  providers: {
    source: filesystem,
  },
});

await graph.initialize();
const report = await graph.ingest({ source: 'filesystem' });
```

## Comportamiento

- Cada archivo válido conserva su **ruta relativa** respecto a `rootDirectory`.
- Los enlaces simbólicos y las rutas que escapan del directorio raíz se rechazan (no se leen).
- Los archivos que superan el límite configurado (`maxDocumentBytes` del grafo) se omiten; la
  ingesta los reporta como `skipped` sin cargar su contenido.
- El listado es **perezoso**: `list()` recorre el árbol de forma incremental.

- Cada `.gitignore` se aplica a su directorio, como en Git, y la carpeta `.git` se omite.
- Los directorios o archivos ilegibles se informan como `skipped` sin detener el resto.
- Los formatos binarios (PDF, DOCX…) se entregan con `encoding: 'binary'`: un carácter por byte.

## Entorno

Solo **Node.js** (`execution: 'local'`). No usar en navegador.
