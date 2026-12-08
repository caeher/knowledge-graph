import { KnowledgeGraphProviderError } from '@caeher/knowledge-graph-contracts';

import type { KgeEmbeddingEmbedResponse } from './types.js';
import {
  readRecord,
  readRequiredString,
  throwIfIssues,
  type ValidationIssue,
} from './validate-common.js';

function parseVector(
  value: unknown,
  path: string,
  issues: ValidationIssue[],
): number[] | undefined {
  if (!Array.isArray(value)) {
    issues.push({ path, reason: 'Expected an array of numbers.' });
    return undefined;
  }
  const numbers: number[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const entry = value[index];
    if (typeof entry !== 'number' || !Number.isFinite(entry)) {
      issues.push({
        path: `${path}[${String(index)}]`,
        reason: 'Expected a finite number.',
      });
      return undefined;
    }
    numbers.push(entry);
  }
  return numbers;
}

export function parseKgeEmbeddingEmbedResponse(
  payload: unknown,
  expectedCount: number,
  expectedDimensions?: number | undefined,
): KgeEmbeddingEmbedResponse {
  const issues: ValidationIssue[] = [];
  const root = readRecord(payload, 'response', issues);
  if (root === undefined) {
    throwIfIssues(issues);
    throw new Error('unreachable');
  }

  const model = readRequiredString(root, 'model', 'response', issues);
  const vectorsRaw = root.vectors;
  const vectors: number[][] = [];
  if (!Array.isArray(vectorsRaw)) {
    issues.push({ path: 'response.vectors', reason: 'Expected an array.' });
  } else {
    for (let index = 0; index < vectorsRaw.length; index += 1) {
      const parsed = parseVector(
        vectorsRaw[index],
        `response.vectors[${String(index)}]`,
        issues,
      );
      if (parsed === undefined) {
        continue;
      }
      if (
        expectedDimensions !== undefined &&
        parsed.length !== expectedDimensions
      ) {
        issues.push({
          path: `response.vectors[${String(index)}]`,
          reason: `Expected dimension ${String(expectedDimensions)}, received ${String(parsed.length)}.`,
        });
      }
      vectors.push(parsed);
    }
  }

  throwIfIssues(issues);
  if (vectors.length !== expectedCount) {
    throw new KnowledgeGraphProviderError(
      'Embedding response row count mismatch.',
      {
        context: { expected: expectedCount, received: vectors.length },
        retryable: false,
      },
    );
  }
  if (model === undefined) {
    throwIfIssues([
      { path: 'response', reason: 'Incomplete embedding response.' },
    ]);
  }

  return { model: model ?? '', vectors };
}
