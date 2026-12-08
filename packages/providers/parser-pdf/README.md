# @caeher/knowledge-graph-provider-parser-pdf

Provider `parser` para **PDF**: extrae texto por página, metadatos del documento y procedencia
con número de página por bloque (`metadata.frontmatter.blockProvenance`).

## Uso

```ts
import { selectDocumentParser } from '@caeher/knowledge-graph-contracts';
import {
  createPdfDocumentParserProvider,
  readBlockProvenancePage,
} from '@caeher/knowledge-graph-provider-parser-pdf';

const pdf = createPdfDocumentParserProvider({
  limits: { maxPages: 500 },
});

const parser = selectDocumentParser([pdf], {
  mimeType: 'application/pdf',
});

const { document } = await parser!.parse(
  {
    content: latin1Payload,
    encoding: 'latin1',
    mimeType: 'application/pdf',
  },
  ctx,
);

const page = readBlockProvenancePage(
  document.metadata.frontmatter,
  document.blocks[0]!.id,
);
```

Los rangos se refieren a `document.text`, el texto extraído. Para citar un chunk, usa
`readPagesInRange(document, chunk.range)`. Si el PDF tiene índice, `frontmatter.pdf.outline` contiene
sus títulos, páginas y jerarquía. El texto a varias columnas se lee columna a columna.

## Límites

- `maxPages`, `maxCompressedBytes`, `maxExtractedTextLength`, `maxProcessingMs`.
- PDF sin capa de texto (escaneado) → error `no_text` (no OCR).
- Archivos cifrados o corruptos → errores específicos en `KnowledgeGraphProviderError.context`.
