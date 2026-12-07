import type { LlmMessage } from './llm-types.js';

/**
 * Plantilla versionada que separa instrucciones fijas del contenido documental
 * delimitado (mitigación estructural frente a prompt injection).
 */
export interface DelimitedDocumentPromptTemplate {
  readonly id: string;
  readonly version: string;
  readonly systemInstructions: string;
  readonly documentBeginMarker: string;
  readonly documentEndMarker: string;
  readonly userPreamble?: string | undefined;
}

export const DEFAULT_DOCUMENT_BEGIN_MARKER = '<<KG_DOCUMENT>>' as const;
export const DEFAULT_DOCUMENT_END_MARKER = '<<KG_END_DOCUMENT>>' as const;

export function createDelimitedDocumentPromptTemplate(
  input: Pick<
    DelimitedDocumentPromptTemplate,
    'id' | 'version' | 'systemInstructions'
  > &
    Partial<
      Pick<
        DelimitedDocumentPromptTemplate,
        'documentBeginMarker' | 'documentEndMarker' | 'userPreamble'
      >
    >,
): DelimitedDocumentPromptTemplate {
  return {
    id: input.id,
    version: input.version,
    systemInstructions: input.systemInstructions,
    documentBeginMarker:
      input.documentBeginMarker ?? DEFAULT_DOCUMENT_BEGIN_MARKER,
    documentEndMarker: input.documentEndMarker ?? DEFAULT_DOCUMENT_END_MARKER,
    userPreamble: input.userPreamble,
  };
}

/**
 * Envuelve el texto del documento entre marcadores explícitos. El contenido se trata
 * como dato no confiable y no se mezcla con las instrucciones del sistema.
 */
export function wrapUntrustedDocumentContent(
  template: Pick<
    DelimitedDocumentPromptTemplate,
    'documentBeginMarker' | 'documentEndMarker'
  >,
  documentText: string,
): string {
  // Un marcador dentro del documento permitiría "cerrarlo" y hacerse pasar por
  // instrucciones; se busca sin distinguir mayúsculas porque el modelo tampoco lo hace.
  const markers = new RegExp(
    [template.documentBeginMarker, template.documentEndMarker]
      .map((marker) => marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|'),
    'gi',
  );
  const safeText = documentText.replace(markers, '[document marker removed]');
  return `${template.documentBeginMarker}\n${safeText}\n${template.documentEndMarker}`;
}

export function renderDelimitedDocumentMessages(
  template: DelimitedDocumentPromptTemplate,
  documentText: string,
): readonly LlmMessage[] {
  const wrapped = wrapUntrustedDocumentContent(template, documentText);
  const userContent = template.userPreamble
    ? `${template.userPreamble}\n\n${wrapped}`
    : wrapped;
  return [
    { role: 'system', content: template.systemInstructions },
    { role: 'user', content: userContent },
  ];
}
