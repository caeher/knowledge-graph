import {
  ENTITY_EXTRACTION_TYPES,
  isEntityExtractionType,
  KnowledgeGraphConfigurationError,
  type EntityExtractionMethod,
} from '@caeher/knowledge-graph-contracts';

import {
  KGE_OPERATIONS,
  KGE_PROTOCOL_ID,
  type KgeOperation,
} from './constants.js';
import { assertCompatibleProtocolVersion } from './semver.js';
import type { KgeDescriptor } from './types.js';
import {
  readNumber,
  readRecord,
  readRequiredString,
  readString,
  readStringArray,
  throwIfIssues,
  type ValidationIssue,
} from './validate-common.js';

const ENTITY_METHODS = [
  'dictionary',
  'rules',
  'llm',
] as const satisfies readonly EntityExtractionMethod[];
const KEYWORD_METHODS = ['tf-idf', 'yake'] as const;

/** Una versión menor posterior puede añadir valores: los desconocidos se ignoran. */
function keepKnown<T extends string>(
  values: readonly string[] | undefined,
  known: readonly T[],
): T[] {
  return (values ?? []).filter((value): value is T =>
    (known as readonly string[]).includes(value),
  );
}

function readPositiveInteger(
  record: Record<string, unknown>,
  key: string,
  path: string,
  issues: ValidationIssue[],
): number | undefined {
  const value = readNumber(record, key, path, issues);
  if (value !== undefined && (!Number.isInteger(value) || value <= 0)) {
    issues.push({
      path: `${path}.${key}`,
      reason: 'Expected a positive integer.',
    });
    return undefined;
  }
  return value;
}

function parseEntity(
  value: unknown,
  issues: ValidationIssue[],
): KgeDescriptor['entity'] {
  const path = 'descriptor.entity';
  const record = readRecord(value, path, issues);
  if (record === undefined) {
    return undefined;
  }
  const types = readStringArray(record, 'allowedTypes', path, issues);
  return {
    methods: keepKnown(
      readStringArray(record, 'methods', path, issues),
      ENTITY_METHODS,
    ),
    allowedTypes:
      types === undefined
        ? ENTITY_EXTRACTION_TYPES
        : types.filter(isEntityExtractionType),
  };
}

function parseKeyword(
  value: unknown,
  issues: ValidationIssue[],
): KgeDescriptor['keyword'] {
  const path = 'descriptor.keyword';
  const record = readRecord(value, path, issues);
  if (record === undefined) {
    return undefined;
  }
  return {
    methods: keepKnown(
      readStringArray(record, 'methods', path, issues),
      KEYWORD_METHODS,
    ),
    maxKeywords: readPositiveInteger(record, 'maxKeywords', path, issues),
  };
}

function parseEmbedding(
  value: unknown,
  issues: ValidationIssue[],
): KgeDescriptor['embedding'] {
  const path = 'descriptor.embedding';
  const record = readRecord(value, path, issues);
  if (record === undefined) {
    return undefined;
  }
  const model = readRequiredString(record, 'model', path, issues);
  const dimensions = readPositiveInteger(record, 'dimensions', path, issues);
  if (record.dimensions === undefined) {
    issues.push({
      path: `${path}.dimensions`,
      reason: 'Required number is missing.',
    });
  }
  const normalization =
    readString(record, 'normalization', path, issues) ?? 'none';
  if (normalization !== 'none' && normalization !== 'l2') {
    issues.push({
      path: `${path}.normalization`,
      reason: "Expected 'none' or 'l2'.",
    });
    return undefined;
  }
  const maxBatchSize = readPositiveInteger(
    record,
    'maxBatchSize',
    path,
    issues,
  );
  return model === undefined || dimensions === undefined
    ? undefined
    : { model, dimensions, normalization, maxBatchSize };
}

export function parseKgeDescriptor(
  payload: unknown,
  clientVersion: string,
): KgeDescriptor {
  const issues: ValidationIssue[] = [];
  const root = readRecord(payload, 'descriptor', issues) ?? {};
  throwIfIssues(issues);

  const protocol = readRequiredString(root, 'protocol', 'descriptor', issues);
  if (protocol !== undefined && protocol !== KGE_PROTOCOL_ID) {
    issues.push({
      path: 'descriptor.protocol',
      reason: `Expected protocol id ${KGE_PROTOCOL_ID}.`,
    });
  }
  const protocolVersion =
    readRequiredString(root, 'protocolVersion', 'descriptor', issues) ?? '';
  throwIfIssues(issues);
  // El resto del descriptor puede tener otra forma en otra versión mayor.
  assertCompatibleProtocolVersion(clientVersion, protocolVersion);

  const serviceVersion =
    readRequiredString(root, 'serviceVersion', 'descriptor', issues) ?? '';
  const operations = readStringArray(root, 'operations', 'descriptor', issues);
  if (root.operations === undefined) {
    issues.push({
      path: 'descriptor.operations',
      reason: 'Required array is missing.',
    });
  }
  const descriptor: KgeDescriptor = {
    protocol: KGE_PROTOCOL_ID,
    protocolVersion,
    serviceVersion,
    operations: keepKnown(operations, KGE_OPERATIONS),
    entity:
      root.entity === undefined ? undefined : parseEntity(root.entity, issues),
    keyword:
      root.keyword === undefined
        ? undefined
        : parseKeyword(root.keyword, issues),
    embedding:
      root.embedding === undefined
        ? undefined
        : parseEmbedding(root.embedding, issues),
  };
  throwIfIssues(issues);
  return descriptor;
}

export function assertOperationSupported(
  descriptor: KgeDescriptor,
  operation: KgeOperation,
): void {
  if (!descriptor.operations.includes(operation)) {
    throw new KnowledgeGraphConfigurationError(
      `Remote service does not advertise operation ${operation}.`,
      { context: { operations: descriptor.operations } },
    );
  }
}
