import { KnowledgeGraphValidationError } from '@caeher/knowledge-graph-contracts';

import type { ValidationIssue } from './validation-issue.js';

export type { ValidationIssue } from './validation-issue.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readRecord(
  value: unknown,
  path: string,
  issues: ValidationIssue[],
): Record<string, unknown> | undefined {
  if (!isRecord(value)) {
    issues.push({ path, reason: 'Expected an object.' });
    return undefined;
  }
  return value;
}

export function readString(
  record: Record<string, unknown>,
  key: string,
  path: string,
  issues: ValidationIssue[],
): string | undefined {
  const value = record[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'string') {
    issues.push({ path: `${path}.${key}`, reason: 'Expected a string.' });
    return undefined;
  }
  return value;
}

export function readRequiredString(
  record: Record<string, unknown>,
  key: string,
  path: string,
  issues: ValidationIssue[],
): string | undefined {
  const value = readString(record, key, path, issues);
  if (value === undefined) {
    issues.push({
      path: `${path}.${key}`,
      reason: 'Required string is missing.',
    });
  }
  return value;
}

export function readNumber(
  record: Record<string, unknown>,
  key: string,
  path: string,
  issues: ValidationIssue[],
): number | undefined {
  const value = record[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    issues.push({
      path: `${path}.${key}`,
      reason: 'Expected a finite number.',
    });
    return undefined;
  }
  return value;
}

export function readBoolean(
  record: Record<string, unknown>,
  key: string,
  path: string,
  issues: ValidationIssue[],
): boolean | undefined {
  const value = record[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'boolean') {
    issues.push({ path: `${path}.${key}`, reason: 'Expected a boolean.' });
    return undefined;
  }
  return value;
}

export function readStringArray(
  record: Record<string, unknown>,
  key: string,
  path: string,
  issues: ValidationIssue[],
): readonly string[] | undefined {
  const value = record[key];
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    issues.push({ path: `${path}.${key}`, reason: 'Expected an array.' });
    return undefined;
  }
  const items: string[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const entry = value[index];
    if (typeof entry !== 'string') {
      issues.push({
        path: `${path}.${key}[${String(index)}]`,
        reason: 'Expected a string.',
      });
      continue;
    }
    items.push(entry);
  }
  return items;
}

export function readRange(
  record: Record<string, unknown>,
  key: string,
  path: string,
  issues: ValidationIssue[],
): { start: number; end: number } | undefined {
  const child = readRecord(record[key], `${path}.${key}`, issues);
  if (child === undefined) {
    return undefined;
  }
  const start = readNumber(child, 'start', `${path}.${key}`, issues);
  const end = readNumber(child, 'end', `${path}.${key}`, issues);
  if (start === undefined || end === undefined) {
    return undefined;
  }
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end < start
  ) {
    issues.push({
      path: `${path}.${key}`,
      reason: 'Invalid UTF-16 range (start/end integers, 0 <= start <= end).',
    });
    return undefined;
  }
  return { start, end };
}

/** Comprueba que el servicio responde sobre el elemento solicitado. */
export function checkEcho(
  key: string,
  received: string | undefined,
  expected: string,
  issues: ValidationIssue[],
): void {
  if (received !== undefined && received !== expected) {
    issues.push({
      path: `response.${key}`,
      reason: 'Does not match the request.',
    });
  }
}

/** Comprueba que el rango existe en el texto enviado y contiene `surface`. */
export function checkEvidence(
  source: string,
  surface: string,
  range: { readonly start: number; readonly end: number },
  path: string,
  issues: ValidationIssue[],
): void {
  if (
    surface === '' ||
    range.end > source.length ||
    source.slice(range.start, range.end) !== surface
  ) {
    issues.push({
      path: `${path}.range`,
      reason:
        'Range does not contain the reported text (offsets are UTF-16 units).',
    });
  }
}

export function throwIfIssues(issues: ValidationIssue[]): void {
  if (issues.length > 0) {
    throw new KnowledgeGraphValidationError(issues);
  }
}
