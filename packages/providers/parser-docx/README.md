# @knowledge-graph/provider-parser-docx

Provider `parser` para **DOCX** (OOXML): encabezados, listas, tablas, hipervínculos y propiedades
del documento (`docProps/core.xml`).

## Uso

```ts
import { selectDocumentParser } from '@knowledge-graph/contracts';
import { createDocxDocumentParserProvider } from '@knowledge-graph/provider-parser-docx';

const docx = createDocxDocumentParserProvider({
  limits: { maxCompressionRatio: 100 },
});

const parser = selectDocumentParser([docx], {
  fileExtension: 'docx',
});

const { document } = await parser!.parse(
  {
    content: latin1Payload,
    encoding: 'latin1',
    fileExtension: 'docx',
  },
  ctx,
);
```

## Límites

- `maxCompressedBytes`, `maxCompressionRatio` (rechazo anti zip-bomb), `maxProcessingMs`.
