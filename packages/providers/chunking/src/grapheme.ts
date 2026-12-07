const graphemeSegmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : undefined;

/** Índices UTF-16 donde comienza cada grafo (grapheme cluster). */
export function graphemeBoundaries(text: string): readonly number[] {
  if (text.length === 0) {
    return [0];
  }
  if (graphemeSegmenter === undefined) {
    const indices: number[] = [0];
    for (let index = 1; index < text.length; index += 1) {
      indices.push(index);
    }
    indices.push(text.length);
    return indices;
  }
  const indices: number[] = [0];
  for (const segment of graphemeSegmenter.segment(text)) {
    const index = segment.index;
    if (index > 0 && index !== indices[indices.length - 1]) {
      indices.push(index);
    }
  }
  if (indices[indices.length - 1] !== text.length) {
    indices.push(text.length);
  }
  return indices;
}

/** Ajusta `end` hacia atrás hasta un límite de grafo válido (sin partir emojis). */
export function alignEndToGraphemeBoundary(
  text: string,
  start: number,
  end: number,
): number {
  if (end <= start) {
    return start;
  }
  if (end >= text.length) {
    return text.length;
  }
  const boundaries = graphemeBoundaries(text.slice(start));
  let best = start;
  for (const relative of boundaries) {
    const absolute = start + relative;
    if (absolute > end) {
      break;
    }
    best = absolute;
  }
  return best === start && end > start ? start + boundaries[1]! : best;
}

/** Ajusta `start` hacia adelante hasta un límite de grafo válido. */
export function alignStartToGraphemeBoundary(
  text: string,
  start: number,
): number {
  if (start <= 0) {
    return 0;
  }
  if (start >= text.length) {
    return text.length;
  }
  const boundaries = graphemeBoundaries(text);
  for (const boundary of boundaries) {
    if (boundary >= start) {
      return boundary;
    }
  }
  return text.length;
}
