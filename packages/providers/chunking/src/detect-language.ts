const EN_MARKERS = [
  ' the ',
  ' and ',
  ' is ',
  ' are ',
  ' with ',
  ' for ',
  ' this ',
  ' that ',
];
const ES_MARKERS = [
  ' el ',
  ' la ',
  ' los ',
  ' las ',
  ' de ',
  ' que ',
  ' en ',
  ' con ',
  ' para ',
];

/**
 * Detección ligera es/en sobre texto normalizado (sin dependencias externas).
 * Devuelve un código ISO 639-1 aproximado o `und` si no hay señal clara.
 */
export function detectLanguage(text: string): string {
  const sample = ` ${text.toLowerCase().slice(0, 8_000)} `;
  let enScore = 0;
  let esScore = 0;
  for (const marker of EN_MARKERS) {
    let position = 0;
    while (position < sample.length) {
      const index = sample.indexOf(marker, position);
      if (index === -1) {
        break;
      }
      enScore += 1;
      position = index + marker.length;
    }
  }
  for (const marker of ES_MARKERS) {
    let position = 0;
    while (position < sample.length) {
      const index = sample.indexOf(marker, position);
      if (index === -1) {
        break;
      }
      esScore += 1;
      position = index + marker.length;
    }
  }
  if (enScore === 0 && esScore === 0) {
    if (/[áéíóúñü]/iu.test(sample)) {
      return 'es';
    }
    return 'und';
  }
  return enScore >= esScore ? 'en' : 'es';
}
