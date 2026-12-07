/**
 * Jaccard sobre conjuntos de n-gramas de caracteres (similitud difusa ortográfica).
 */
export function compareCharacterNgramJaccard(
  left: string,
  right: string,
  ngramSize = 2,
): number {
  if (left.length === 0 || right.length === 0) {
    return 0;
  }
  if (left === right) {
    return 1;
  }
  if (ngramSize <= 0) {
    return 0;
  }
  const leftGrams = buildCharacterNgramSet(left, ngramSize);
  const rightGrams = buildCharacterNgramSet(right, ngramSize);
  if (leftGrams.size === 0 && rightGrams.size === 0) {
    return 0;
  }
  if (leftGrams.size === 0 || rightGrams.size === 0) {
    return 0;
  }
  let intersection = 0;
  const smaller = leftGrams.size <= rightGrams.size ? leftGrams : rightGrams;
  const larger = leftGrams.size <= rightGrams.size ? rightGrams : leftGrams;
  for (const gram of smaller) {
    if (larger.has(gram)) {
      intersection += 1;
    }
  }
  const union = leftGrams.size + rightGrams.size - intersection;
  if (union === 0) {
    return 0;
  }
  return intersection / union;
}

function buildCharacterNgramSet(
  text: string,
  ngramSize: number,
): ReadonlySet<string> {
  if (text.length < ngramSize) {
    return new Set();
  }
  const grams = new Set<string>();
  for (let index = 0; index <= text.length - ngramSize; index += 1) {
    grams.add(text.slice(index, index + ngramSize));
  }
  return grams;
}
