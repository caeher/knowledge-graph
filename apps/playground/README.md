# Playground

Aplicación con Next.js que usa la librería como lo haría cualquier proyecto externo.

```sh
pnpm install
pnpm build
pnpm --filter @knowledge-graph/playground dev
```

Abra <http://localhost:3000> y pulse **Cargar ejemplo**. Funciona en memoria, sin claves ni
servicios.

## Qué permite

- Crear y editar nodos y relaciones.
- Importar Markdown, texto, HTML, PDF y DOCX, con el avance de cada etapa.
- Importar y exportar el grafo en JSON, JSONL, GraphML y GEXF.
- Cambiar de almacenamiento y de modelos, y comprobar si responden.

## Claves y servicios

Copie `.env.example` como `.env.local` y reinicie el servidor. Las claves solo se leen en el
servidor: el navegador recibe qué variables faltan, nunca sus valores. Con un modelo remoto, el
texto de los documentos se envía a ese servicio.

El servidor escucha solo en este equipo y guarda un único grafo compartido, sin usuarios ni
permisos. No lo publique en Internet tal cual.

## Solo API pública

La regla `architecture/public-api` de ESLint impide importar rutas internas de los paquetes
desde `apps` y `examples`.
