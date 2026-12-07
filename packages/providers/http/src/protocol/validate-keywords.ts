import type {
  KgeKeywordAppearanceWire,
  KgeKeywordExtractRequest,
  KgeKeywordExtractResponse,
  KgeKeywordWire,
} from './types.js';
import {
  checkEcho,
  checkEvidence,
  readNumber,
  readRange,
  readRecord,
  readRequiredString,
  throwIfIssues,
  type ValidationIssue,
} from './validate-common.js';

function parseAppearance(
  value: unknown,
  source: string,
  path: string,
  issues: ValidationIssue[],
): KgeKeywordAppearanceWire | undefined {
  const record = readRecord(value, path, issues);
  if (record === undefined) {
    return undefined;
  }
  const surface = readRequiredString(record, 'surface', path, issues);
  const range = readRange(record, 'range', path, issues);
  if (surface === undefined || range === undefined) {
    return undefined;
  }
  checkEvidence(source, surface, range, path, issues);
  return { surface, range };
}

function parseKeyword(
  value: unknown,
  source: string,
  path: string,
  issues: ValidationIssue[],
): KgeKeywordWire | undefined {
  const record = readRecord(value, path, issues);
  if (record === undefined) {
    return undefined;
  }
  const canonical = readRequiredString(record, 'canonical', path, issues);
  const score = readNumber(record, 'score', path, issues);
  if (record.score === undefined) {
    issues.push({
      path: `${path}.score`,
      reason: 'Required number is missing.',
    });
  }
  const methodRaw = readRequiredString(record, 'method', path, issues);
  const appearancesRaw = record.appearances;

  let method: 'tf-idf' | 'yake' | undefined;
  if (methodRaw === 'tf-idf' || methodRaw === 'yake') {
    method = methodRaw;
  } else if (methodRaw !== undefined) {
    issues.push({ path: `${path}.method`, reason: 'Expected tf-idf or yake.' });
  }

  if (
    score !== undefined &&
    (score < 0 || score > 1 || !Number.isFinite(score))
  ) {
    issues.push({
      path: `${path}.score`,
      reason: 'Score must be a finite number in [0, 1].',
    });
  }

  const appearances: KgeKeywordAppearanceWire[] = [];
  if (!Array.isArray(appearancesRaw)) {
    issues.push({ path: `${path}.appearances`, reason: 'Expected an array.' });
  } else {
    for (let index = 0; index < appearancesRaw.length; index += 1) {
      const parsed = parseAppearance(
        appearancesRaw[index],
        source,
        `${path}.appearances[${String(index)}]`,
        issues,
      );
      if (parsed !== undefined) {
        appearances.push(parsed);
      }
    }
  }

  if (canonical === undefined || score === undefined || method === undefined) {
    return undefined;
  }

  return { canonical, score, method, appearances };
}

export function parseKgeKeywordExtractResponse(
  payload: unknown,
  request: KgeKeywordExtractRequest,
): KgeKeywordExtractResponse {
  const issues: ValidationIssue[] = [];
  const root = readRecord(payload, 'response', issues);
  if (root === undefined) {
    throwIfIssues(issues);
    throw new Error('unreachable');
  }

  const documentId = readRequiredString(root, 'documentId', 'response', issues);
  checkEcho('documentId', documentId, request.documentId, issues);
  const language = readRequiredString(root, 'language', 'response', issues);
  const methodRaw = readRequiredString(root, 'method', 'response', issues);
  let method: 'tf-idf' | 'yake' | undefined;
  if (methodRaw === 'tf-idf' || methodRaw === 'yake') {
    method = methodRaw;
  } else if (methodRaw !== undefined) {
    issues.push({
      path: 'response.method',
      reason: 'Expected tf-idf or yake.',
    });
  }

  const keywordsRaw = root.keywords;
  const keywords: KgeKeywordWire[] = [];
  if (!Array.isArray(keywordsRaw)) {
    issues.push({ path: 'response.keywords', reason: 'Expected an array.' });
  } else {
    for (let index = 0; index < keywordsRaw.length; index += 1) {
      const parsed = parseKeyword(
        keywordsRaw[index],
        request.source,
        `response.keywords[${String(index)}]`,
        issues,
      );
      if (parsed !== undefined) {
        keywords.push(parsed);
      }
    }
  }

  if (
    documentId === undefined ||
    language === undefined ||
    method === undefined
  ) {
    issues.push({ path: 'response', reason: 'Incomplete keyword response.' });
  }
  throwIfIssues(issues);
  if (
    documentId === undefined ||
    language === undefined ||
    method === undefined
  ) {
    throw new Error('unreachable');
  }

  return {
    documentId,
    language,
    method,
    keywords,
  };
}
