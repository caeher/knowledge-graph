# @caeher/knowledge-graph-provider-source-web

Providers `source` remotos para páginas web y APIs HTTP JSON. Incluye rastreo acotado, sitemap,
paginación y peticiones condicionales (`ETag` / `Last-Modified`).

## Web

```ts
import { createWebSourceProvider } from '@caeher/knowledge-graph-provider-source-web';

const web = createWebSourceProvider({
  discovery: { mode: 'urls', urls: ['https://example.com/docs/intro'] },
  limits: { maxPages: 50, maxDepth: 2 },
  respectRobots: true,
});
```

Modos de descubrimiento: `urls`, `sitemap` y `crawl` (mismo dominio o lista explícita de hosts).

## API HTTP

```ts
import { createHttpApiSourceProvider } from '@caeher/knowledge-graph-provider-source-web';

const api = createHttpApiSourceProvider({
  url: 'https://api.example.com/items',
  pagination: { type: 'query', param: 'page', maxPages: 5, startPage: 1 },
  transformResponse: (payload) => {
    const items = (payload as { items: { body: string; title: string }[] })
      .items;
    return items.map((item) => ({
      content: item.body,
      title: item.title,
      mimeType: 'text/plain',
    }));
  },
});
```

## Seguridad

Por defecto se bloquean hosts privados y locales (protección SSRF), también tras redirecciones.
Se comprueban los rangos especiales de IPv4 e IPv6 y, con el `fetch` global, también las
direcciones a las que resuelve el nombre. La comprobación DNS es previa a la conexión: frente a
un DNS hostil que cambie de respuesta, añade además un proxy o cortafuegos de salida.

Al redirigir a otro origen se eliminan las cabeceras con posibles credenciales, y cada respuesta
está limitada por `maxBodyBytes` (64 MiB por defecto). Para pruebas con un servidor local, usa `allowPrivateAddresses: true`.

## Entorno

Node.js (`execution: 'remote'`). Permite inyectar `fetch` para pruebas sin red pública.
