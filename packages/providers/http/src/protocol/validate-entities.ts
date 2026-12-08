import {
  isEntityExtractionType,
  type EntityExtractionMethod,
  type EntityExtractionType,
} from '@caeher/knowledge-graph-contracts';

import type {
  KgeEntityExtractRequest,
  KgeEntityExtractResponse,
  KgeEntityMentionWire,
} from './types.js';
import {
  checkEcho,
  checkEvidence,
  readNumber,
  readRange,
  readRecord,
  readRequiredString,
  readString,
  throwIfIssues,
  type ValidationIssue,
} from './validate-common.js';

const ENTITY_METHODS = [
  'dictionary',
  'rules',
  'llm',
] as const satisfies readonly EntityExtractionMethod[];

function isEntityMethod(value: string): value is EntityExtractionMethod {
  return (ENTITY_METHODS as readonly string[]).includes(value);
}

function parseMention(
  value: unknown,
  path: string,
  issues: ValidationIssue[],
): KgeEntityMentionWire | undefined {
  const record = readRecord(value, path, issues);
  if (record === undefined) {
    return undefined;
  }
  const text = readRequiredString(record, 'text', path, issues);
  const typeRaw = readRequiredString(record, 'type', path, issues);
  const confidence = readNumber(record, 'confidence', path, issues);
  if (record.confidence === undefined) {
    issues.push({
      path: `${path}.confidence`,
      reason: 'Required number is missing.',
    });
  }
  const range = readRange(record, 'range', path, issues);
  const methodRaw = readRequiredString(record, 'method', path, issues);
  const canonical = readString(record, 'canonical', path, issues);

  let type: EntityExtractionType | undefined;
  if (typeRaw !== undefined) {
    if (isEntityExtractionType(typeRaw)) {
      type = typeRaw;
    } else {
      issues.push({
        path: `${path}.type`,
        reason: `Invalid entity type: ${typeRaw}.`,
      });
    }
  }

  let method: EntityExtractionMethod | undefined;
  if (methodRaw !== undefined) {
    if (isEntityMethod(methodRaw)) {
      method = methodRaw;
    } else {
      issues.push({
        path: `${path}.method`,
        reason: `Invalid extraction method: ${methodRaw}.`,
      });
    }
  }

  if (
    confidence !== undefined &&
    (confidence < 0 || confidence > 1 || !Number.isFinite(confidence))
  ) {
    issues.push({
      path: `${path}.confidence`,
      reason: 'Confidence must be a finite number in [0, 1].',
    });
  }

  if (
    text === undefined ||
    type === undefined ||
    confidence === undefined ||
    range === undefined ||
    method === undefined
  ) {
    return undefined;
  }

  return {
    text,
    type,
    confidence,
    range,
    method,
    ...(canonical !== undefined ? { canonical } : {}),
  };
}

export function parseKgeEntityExtractResponse(
  payload: unknown,
  request: KgeEntityExtractRequest,
): KgeEntityExtractResponse {
  const issues: ValidationIssue[] = [];
  const root = readRecord(payload, 'response', issues);
  if (root === undefined) {
    throwIfIssues(issues);
    throw new Error('unreachable');
  }

  const documentId = readRequiredString(root, 'documentId', 'response', issues);
  const chunkId = readRequiredString(root, 'chunkId', 'response', issues);
  checkEcho('documentId', documentId, request.documentId, issues);
  checkEcho('chunkId', chunkId, request.chunkId, issues);
  const mentionsRaw = root.mentions;
  const mentions: KgeEntityMentionWire[] = [];
  if (!Array.isArray(mentionsRaw)) {
    issues.push({ path: 'response.mentions', reason: 'Expected an array.' });
  } else {
    for (let index = 0; index < mentionsRaw.length; index += 1) {
      const parsed = parseMention(
        mentionsRaw[index],
        `response.mentions[${String(index)}]`,
        issues,
      );
      if (parsed === undefined) {
        continue;
      }
      checkEvidence(
        request.text,
        parsed.text,
        parsed.range,
        `response.mentions[${String(index)}]`,
        issues,
      );
      // No todos los modelos admiten limitar los tipos: se aplica también aquí.
      if (request.schema?.allowedTypes.includes(parsed.type) !== false) {
        mentions.push(parsed);
      }
    }
  }

  throwIfIssues(issues);
  if (documentId === undefined || chunkId === undefined) {
    throwIfIssues([
      { path: 'response', reason: 'Incomplete entity response.' },
    ]);
  }

  return {
    documentId: documentId ?? '',
    chunkId: chunkId ?? '',
    mentions,
  };
}
