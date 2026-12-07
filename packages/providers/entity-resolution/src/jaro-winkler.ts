/**
 * Similitud Jaro-Winkler en [0, 1] sobre cadenas ya normalizadas (p. ej. clave canónica).
 */
export function compareJaroWinkler(left: string, right: string): number {
  if (left === right) {
    return 1;
  }
  if (left.length === 0 || right.length === 0) {
    return 0;
  }

  const matchDistance = Math.max(
    Math.floor(Math.max(left.length, right.length) / 2) - 1,
    0,
  );
  const leftMatches = new Array<boolean>(left.length).fill(false);
  const rightMatches = new Array<boolean>(right.length).fill(false);

  let matches = 0;
  for (let leftIndex = 0; leftIndex < left.length; leftIndex += 1) {
    const start = Math.max(0, leftIndex - matchDistance);
    const end = Math.min(
      rightIndexBound(right.length, leftIndex + matchDistance + 1),
      right.length,
    );
    for (let rightIndex = start; rightIndex < end; rightIndex += 1) {
      if (rightMatches[rightIndex] || left[leftIndex] !== right[rightIndex]) {
        continue;
      }
      leftMatches[leftIndex] = true;
      rightMatches[rightIndex] = true;
      matches += 1;
      break;
    }
  }

  if (matches === 0) {
    return 0;
  }

  let transpositions = 0;
  let rightScan = 0;
  for (let leftIndex = 0; leftIndex < left.length; leftIndex += 1) {
    if (!leftMatches[leftIndex]) {
      continue;
    }
    while (!rightMatches[rightScan]) {
      rightScan += 1;
    }
    if (left[leftIndex] !== right[rightScan]) {
      transpositions += 1;
    }
    rightScan += 1;
  }

  const jaro =
    (matches / left.length +
      matches / right.length +
      (matches - transpositions / 2) / matches) /
    3;

  let prefix = 0;
  const prefixLimit = Math.min(4, left.length, right.length);
  while (prefix < prefixLimit && left[prefix] === right[prefix]) {
    prefix += 1;
  }

  return jaro + prefix * 0.1 * (1 - jaro);
}

function rightIndexBound(rightLength: number, value: number): number {
  return value < rightLength ? value : rightLength;
}
