import {
  ENTITY_EXTRACTION_TYPES,
  isEntityExtractionType,
  type EntityExtractionMethod,
} from '@knowledge-graph/contracts';

const ENTITY_METHODS = [
  'dictionary',
  'rules',
  'llm',
] as const satisfies readonly EntityExtractionMethod[];

function isEntityExtractionMethod(
  value: string,
): value is EntityExtractionMethod {
  return (ENTITY_METHODS as readonly string[]).includes(value);
}

import {
  KGE_OPERATIONS,
  KGE_PROTOCOL_ID,
  type KgeOperation,
} from './constants.js';
import type { KgeDescriptor } from './types.js';
import { KnowledgeGraphConfigurationError } from '@knowledge-graph/contracts';

import {
  readNumber,
  readRecord,
  readRequiredString,
  readString,
  readStringArray,
  throwIfIssues,
  type ValidationIssue,
} from './validate-common.js';

function parseOperation(
  value: string,
  path: string,
  issues: ValidationIssue[],
): KgeOperation | undefined {
  if ((KGE_OPERATIONS as readonly string[]).includes(value)) {
    return value as KgeOperation;
  }
  issues.push({ path, reason: `Unknown operation: ${value}.` });
  return undefined;
}

export function parseKgeDescriptor(payload: unknown): KgeDescriptor {
  const issues: ValidationIssue[] = [];
  const root = readRecord(payload, 'descriptor', issues);
  if (root === undefined) {
    throwIfIssues(issues);
    throw new Error('unreachable');
  }

  const protocol = readRequiredString(root, 'protocol', 'descriptor', issues);
  if (protocol !== undefined && protocol !== KGE_PROTOCOL_ID) {
    issues.push({
      path: 'descriptor.protocol',
      reason: `Expected protocol id ${KGE_PROTOCOL_ID}.`,
    });
  }

  const protocolVersion = readRequiredString(
    root,
    'protocolVersion',
    'descriptor',
    issues,
  );
  const serviceVersion = readRequiredString(
    root,
    'serviceVersion',
    'descriptor',
    issues,
  );

  const operationStrings = readStringArray(
    root,
    'operations',
    'descriptor',
    issues,
  );
  const operations: KgeOperation[] = [];
  if (operationStrings !== undefined) {
    for (let index = 0; index < operationStrings.length; index += 1) {
      const parsed = parseOperation(
        operationStrings[index] ?? '',
        `descriptor.operations[${String(index)}]`,
        issues,
      );
      if (parsed !== undefined) {
        operations.push(parsed);
      }
    }
  } else {
    issues.push({
      path: 'descriptor.operations',
      reason: 'Required array is missing.',
    });
  }

  const entityRecord = readRecord(root.entity, 'descriptor.entity', issues);
  let entity: KgeDescriptor['entity'];
  if (entityRecord !== undefined) {
    const methodsRaw = readStringArray(
      entityRecord,
      'methods',
      'descriptor.entity',
      issues,
    );
    const methods: NonNullable<KgeDescriptor['entity']>['methods'][number][] =
      [];
    if (methodsRaw !== undefined) {
      for (const method of methodsRaw) {
        if (isEntityExtractionMethod(method)) {
          methods.push(method);
        } else {
          issues.push({
            path: 'descriptor.entity.methods',
            reason: `Invalid entity method: ${method}.`,
          });
        }
      }
    }
    const allowedRaw = readStringArray(
      entityRecord,
      'allowedTypes',
      'descriptor.entity',
      issues,
    );
    const allowedTypes: NonNullable<
      KgeDescriptor['entity']
    >['allowedTypes'][number][] = [];
    if (allowedRaw !== undefined) {
      for (const typeName of allowedRaw) {
        if (isEntityExtractionType(typeName)) {
          allowedTypes.push(typeName);
        } else {
          issues.push({
            path: 'descriptor.entity.allowedTypes',
            reason: `Invalid entity type: ${typeName}.`,
          });
        }
      }
    }
    if (allowedTypes.length === 0) {
      for (const typeName of ENTITY_EXTRACTION_TYPES) {
        allowedTypes.push(typeName);
      }
    }
    entity = { methods, allowedTypes };
  }

  const keywordRecord = readRecord(root.keyword, 'descriptor.keyword', issues);
  let keyword: KgeDescriptor['keyword'];
  if (keywordRecord !== undefined) {
    const methodsRaw = readStringArray(
      keywordRecord,
      'methods',
      'descriptor.keyword',
      issues,
    );
    const methods: ('tf-idf' | 'yake')[] = [];
    if (methodsRaw !== undefined) {
      for (const method of methodsRaw) {
        if (method === 'tf-idf' || method === 'yake') {
          methods.push(method);
        } else {
          issues.push({
            path: 'descriptor.keyword.methods',
            reason: `Invalid keyword method: ${method}.`,
          });
        }
      }
    }
    const maxKeywords = readNumber(
      keywordRecord,
      'maxKeywords',
      'descriptor.keyword',
      issues,
    );
    keyword = {
      methods,
      ...(maxKeywords !== undefined ? { maxKeywords } : {}),
    };
  }

  const embeddingRecord = readRecord(
    root.embedding,
    'descriptor.embedding',
    issues,
  );
  let embedding: KgeDescriptor['embedding'];
  if (embeddingRecord !== undefined) {
    const model = readRequiredString(
      embeddingRecord,
      'model',
      'descriptor.embedding',
      issues,
    );
    const dimensions = readNumber(
      embeddingRecord,
      'dimensions',
      'descriptor.embedding',
      issues,
    );
    const normalization = readString(
      embeddingRecord,
      'normalization',
      'descriptor.embedding',
      issues,
    );
    const maxBatchSize = readNumber(
      embeddingRecord,
      'maxBatchSize',
      'descriptor.embedding',
      issues,
    );
    if (
      dimensions !== undefined &&
      (!Number.isInteger(dimensions) || dimensions <= 0)
    ) {
      issues.push({
        path: 'descriptor.embedding.dimensions',
        reason: 'Expected a positive integer.',
      });
    }
    if (
      normalization !== undefined &&
      normalization !== 'none' &&
      normalization !== 'l2'
    ) {
      issues.push({
        path: 'descriptor.embedding.normalization',
        reason: "Expected 'none' or 'l2'.",
      });
    }
    if (
      model !== undefined &&
      dimensions !== undefined &&
      (normalization === 'none' || normalization === 'l2')
    ) {
      embedding = {
        model,
        dimensions,
        normalization,
        ...(maxBatchSize !== undefined ? { maxBatchSize } : {}),
      };
    }
  }

  throwIfIssues(issues);

  if (
    protocolVersion === undefined ||
    serviceVersion === undefined ||
    operations.length === 0
  ) {
    throwIfIssues([
      { path: 'descriptor', reason: 'Descriptor payload is incomplete.' },
    ]);
  }

  return {
    protocol: KGE_PROTOCOL_ID,
    protocolVersion: protocolVersion ?? '',
    serviceVersion: serviceVersion ?? '',
    operations,
    ...(entity !== undefined ? { entity } : {}),
    ...(keyword !== undefined ? { keyword } : {}),
    ...(embedding !== undefined ? { embedding } : {}),
  };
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
