# Playground

Aplicación con Next.js que usa la librería como lo haría cualquier proyecto externo.

```sh
pnpm install
pnpm build
pnpm --filter @caeher/knowledge-graph-playground dev
```

Abra <http://localhost:3000> y pulse **Cargar ejemplo**. Funciona en memoria, sin claves ni
servicios.

## Qué permite

- Crear y editar nodos y relaciones.
- Importar Markdown, texto, HTML, PDF y DOCX, con el avance de cada etapa.
- Importar y exportar el grafo en JSON, JSONL, GraphML y GEXF.
- Cambiar de almacenamiento y de modelos, y comprobar si responden.

## Explorar

- Los nodos más centrales son más grandes y el color indica la comunidad. Se puede filtrar por
  comunidad, tipo y origen, y cambiar la separación, el tamaño, las etiquetas y el tema.
- Hay cuatro renderers y seis disposiciones. Cambiar de renderer conserva la selección, los
  filtros y las posiciones, porque viven en el controlador.
- Lo inferido lleva trazo discontinuo y «≈» en la etiqueta. Sigma y Three.js no dibujan trazos
  discontinuos y usan una línea más tenue. El detalle de un nodo muestra la evidencia de cada
  relación.
- Con el grafo enfocado, las flechas recorren los nodos, Intro abre el detalle y Escape quita la
  selección.
- La búsqueda por significado usa el modelo elegido en «Configuración». El local no necesita
  claves, pero solo acerca textos con palabras parecidas, no sinónimos.

## Pruebas

`pnpm test` comprueba las rutas del servidor. `pnpm build` y `pnpm test:e2e` recorren la
aplicación en Chromium; la primera vez hace falta `pnpm exec playwright install chromium`.

## Claves y servicios

Copie `.env.example` como `.env.local` y reinicie el servidor. Las claves solo se leen en el
servidor: el navegador recibe qué variables faltan, nunca sus valores. Con un modelo remoto, el
texto de los documentos se envía a ese servicio.

El servidor escucha solo en este equipo y guarda un único grafo compartido, sin usuarios ni
permisos. No lo publique en Internet tal cual.

## Solo API pública

La regla `architecture/public-api` de ESLint impide importar rutas internas de los paquetes
desde `apps` y `examples`.
