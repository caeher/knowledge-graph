import type { SourceTextRange } from '@caeher/knowledge-graph-contracts';

/**
 * Pasa un rango relativo al texto del chunk a coordenadas del documento. Si el
 * chunk no es un corte literal de la fuente no hay correspondencia exacta y la
 * evidencia abarca el chunk completo.
 */
export function toDocumentRange(
  chunk: { readonly text: string; readonly range: SourceTextRange },
  local: SourceTextRange,
): SourceTextRange {
  if (chunk.range.end - chunk.range.start !== chunk.text.length) {
    return { start: chunk.range.start, end: chunk.range.end };
  }
  return {
    start: chunk.range.start + local.start,
    end: chunk.range.start + local.end,
  };
}
