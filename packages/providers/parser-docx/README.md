# @caeher/knowledge-graph-provider-parser-docx

Provider `parser` para **DOCX** (OOXML): encabezados, listas, tablas, hipervínculos y propiedades
del documento (`docProps/core.xml`).

## Uso

```ts
import { selectDocumentParser } from '@caeher/knowledge-graph-contracts';
import { createDocxDocumentParserProvider } from '@caeher/knowledge-graph-provider-parser-docx';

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

- `maxCompressedBytes`, `maxUncompressedBytes`, `maxCompressionRatio` (rechazo anti zip-bomb) y
  `maxProcessingMs`. El tamaño se mide al descomprimir, no solo con lo que declara el ZIP.
- Archivos corruptos, cifrados o sin texto → `context.reason` `corrupt`, `encrypted` o `no_text`.

Los rangos se refieren a `document.text`, el texto extraído. No se leen notas al pie, comentarios,
encabezados ni pies de página.
