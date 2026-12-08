# @caeher/knowledge-graph-provider-parser-html

Provider `parser` para **HTML**: convierte páginas en {@link ParsedDocument} según el contrato de
`@caeher/knowledge-graph-contracts`, con extracción opcional del contenido principal (Mozilla Readability)
y metadatos de cabecera (Open Graph, JSON-LD, URL canónica, autoría y fecha).

## Uso

```ts
import { createHtmlDocumentParserProvider } from '@caeher/knowledge-graph-provider-parser-html';
import { selectDocumentParser } from '@caeher/knowledge-graph-contracts';

const html = createHtmlDocumentParserProvider({
  extractMainContent: true,
});

const parser = selectDocumentParser([html], {
  content: '<html><body><article><h1>Hola</h1></article></body></html>',
  mimeType: 'text/html',
  origin: { uri: 'https://example.com/page.html' },
});

const { document, warnings } = await parser!.parse(
  {
    content: '<html>…</html>',
    mimeType: 'text/html',
    origin: { uri: 'https://example.com/page.html' },
  },
  ctx,
);
```

## Comportamiento

- **Sin ejecución de scripts** ni descarga de recursos externos: el HTML se analiza con `linkedom`.
- Se eliminan `script`, `style`, `noscript`, nodos ocultos y marcas `aria-hidden`.
- Con `extractMainContent: true` (por defecto), Readability aísla el artículo principal.
- Los enlaces relativos se resuelven con `<base href>`, `origin.uri` o la URL canónica.
- Los rangos se refieren a `document.text`, el texto legible extraído, y no al HTML: así los
  fragmentos que se analizan no contienen etiquetas, menús ni scripts.
- Metadatos estructurados se exponen en `document.metadata.frontmatter` (`author`, `publishedAt`,
  `language`, `canonicalUrl`, `openGraph`, `jsonLd`).

## Entorno

Solo **Node.js** (`execution: 'local'`).
