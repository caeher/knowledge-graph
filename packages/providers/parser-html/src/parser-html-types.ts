export interface HtmlParserProviderOptions {
  readonly name?: string | undefined;
  /**
   * Si es verdadero (por defecto), aplica Readability para quedarse con el contenido
   * principal y omitir navegación, pies y publicidad.
   */
  readonly extractMainContent?: boolean | undefined;
}

export interface ParseHtmlDocumentConfig {
  readonly extractMainContent: boolean;
}
