# @caeher/knowledge-graph-provider-parser-markdown

Providers `parser` para **texto plano** y **Markdown** (incluye frontmatter, wikilinks de Obsidian
y etiquetas `#tema/subtema`). Producción de {@link ParsedDocument} según el contrato de
`@caeher/knowledge-graph-contracts`.

## Uso

```ts
import {
  createMarkdownDocumentParserProvider,
  createPlainTextDocumentParserProvider,
} from '@caeher/knowledge-graph-provider-parser-markdown';
import { selectDocumentParser } from '@caeher/knowledge-graph-contracts';

const markdown = createMarkdownDocumentParserProvider();
const plain = createPlainTextDocumentParserProvider();

const parser = selectDocumentParser([markdown, plain], {
  content: '# Hola\n\n[[Nota]]',
  mimeType: 'text/markdown',
});

const { document, warnings } = await parser!.parse(
  { content: '# Hola\n\n[[Nota]]', mimeType: 'text/markdown' },
  ctx,
);
```

## Comportamiento

- Cada bloque, enlace y etiqueta conserva un **rango** `[start, end)` sobre el texto original.
- Los wikilinks y las etiquetas **no** se interpretan dentro de bloques o fragmentos de código.
- Un frontmatter YAML inválido emite una advertencia (`invalid_frontmatter`) y el documento se
  procesa igualmente.

## Entorno

Solo **Node.js** (`execution: 'local'`).
