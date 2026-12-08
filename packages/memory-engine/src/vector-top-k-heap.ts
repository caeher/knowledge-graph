import { compareIds } from '@caeher/knowledge-graph-contracts';

export interface VectorTopKCandidate {
  readonly id: string;
  readonly score: number;
}

/**
 * Selección exacta de los K mejores mediante un min-heap de tamaño acotado.
 * Ante empate de puntuación, se prefiere conservar el identificador lexicográficamente menor.
 */
export function selectTopKByScore(
  candidates: Iterable<VectorTopKCandidate>,
  limit: number,
): VectorTopKCandidate[] {
  if (limit <= 0) {
    return [];
  }

  const heap: VectorTopKCandidate[] = [];

  for (const candidate of candidates) {
    if (heap.length < limit) {
      heap.push(candidate);
      bubbleUp(heap, heap.length - 1);
      continue;
    }

    const worst = heap[0]!;
    if (isWorseCandidate(candidate, worst)) {
      continue;
    }

    heap[0] = candidate;
    bubbleDown(heap, 0);
  }

  return [...heap].sort(compareDescendingScore);
}

function isWorseCandidate(
  left: VectorTopKCandidate,
  right: VectorTopKCandidate,
): boolean {
  if (left.score !== right.score) {
    return left.score < right.score;
  }
  return left.id > right.id;
}

function compareDescendingScore(
  left: VectorTopKCandidate,
  right: VectorTopKCandidate,
): number {
  if (right.score !== left.score) {
    return right.score - left.score;
  }
  return compareIds(left.id, right.id);
}

function parentIndex(index: number): number {
  return Math.floor((index - 1) / 2);
}

function leftChildIndex(index: number): number {
  return index * 2 + 1;
}

function bubbleUp(heap: VectorTopKCandidate[], index: number): void {
  let current = index;
  while (current > 0) {
    const parent = parentIndex(current);
    if (!isWorseCandidate(heap[current]!, heap[parent]!)) {
      break;
    }
    [heap[current], heap[parent]] = [heap[parent]!, heap[current]!];
    current = parent;
  }
}

function bubbleDown(heap: VectorTopKCandidate[], index: number): void {
  let current = index;
  while (true) {
    const left = leftChildIndex(current);
    if (left >= heap.length) {
      break;
    }
    let worstChild = left;
    const right = left + 1;
    if (right < heap.length && isWorseCandidate(heap[right]!, heap[left]!)) {
      worstChild = right;
    }
    if (!isWorseCandidate(heap[worstChild]!, heap[current]!)) {
      break;
    }
    [heap[current], heap[worstChild]] = [heap[worstChild]!, heap[current]!];
    current = worstChild;
  }
}
