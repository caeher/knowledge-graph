/** Marca de contenido documental omitido en logs por defecto. */
export const REDACTED_DOCUMENT_PLACEHOLDER = '[redacted:document]' as const;

export interface LogRedactionOptions {
  /**
   * Cuando es `false` (predeterminado), los campos de texto de documentos
   * no aparecen en registros serializados.
   */
  readonly includeDocumentContent?: boolean;
}

const DOCUMENT_CONTENT_KEY =
  /^(contents?|texts?|body|raw(?:Content|Text)?|source(?:Text|Content)?|chunk(?:Text|Content)?|fullText|rawText|markdown|html|prompts?|quotes?|snippets?|excerpts?)$/i;

export function isDocumentContentKey(key: string): boolean {
  return DOCUMENT_CONTENT_KEY.test(key);
}
