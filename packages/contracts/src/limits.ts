import { KnowledgeGraphValidationError } from './errors.js';
import type { ValidationIssue } from './errors.js';

export interface KnowledgeGraphLimits {
  readonly maxDocumentBytes: number;
  readonly maxPropertyLength: number;
  readonly maxBatchItems: number;
  /**
   * Nodos más aristas que puede cargar en memoria una operación sobre el grafo completo
   * (`snapshot`, `export`, `analyze`, `detectCommunities` o una consulta sin acotar).
   */
  readonly maxGraphElements: number;
}

/** Valores por defecto conservadores para validación temprana en ingesta y lotes. */
export const DEFAULT_KNOWLEDGE_GRAPH_LIMITS: KnowledgeGraphLimits = {
  maxDocumentBytes: 52_428_800,
  maxPropertyLength: 65_536,
  maxBatchItems: 1_000,
  maxGraphElements: 1_000_000,
};

function positiveInt(
  field: string,
  value: number,
): ValidationIssue | undefined {
  if (!Number.isInteger(value) || value <= 0) {
    return {
      path: field,
      reason: `Expected a positive integer, received ${String(value)}.`,
    };
  }
  return undefined;
}

export function normalizeKnowledgeGraphLimits(
  partial?: Partial<KnowledgeGraphLimits>,
): KnowledgeGraphLimits {
  const merged = {
    ...DEFAULT_KNOWLEDGE_GRAPH_LIMITS,
    ...partial,
  };

  const issues = [
    positiveInt('maxDocumentBytes', merged.maxDocumentBytes),
    positiveInt('maxPropertyLength', merged.maxPropertyLength),
    positiveInt('maxBatchItems', merged.maxBatchItems),
    positiveInt('maxGraphElements', merged.maxGraphElements),
  ].filter((issue): issue is ValidationIssue => issue !== undefined);

  if (issues.length > 0) {
    throw new KnowledgeGraphValidationError(issues);
  }

  return merged;
}

export function assertDocumentSizeWithinLimit(
  byteLength: number,
  limits: KnowledgeGraphLimits = DEFAULT_KNOWLEDGE_GRAPH_LIMITS,
): void {
  if (byteLength > limits.maxDocumentBytes) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'document.byteLength',
        reason: `Document size ${String(byteLength)} exceeds maxDocumentBytes (${String(limits.maxDocumentBytes)}).`,
      },
    ]);
  }
}

export function assertPropertyLengthWithinLimit(
  propertyPath: string,
  length: number,
  limits: KnowledgeGraphLimits = DEFAULT_KNOWLEDGE_GRAPH_LIMITS,
): void {
  if (length > limits.maxPropertyLength) {
    throw new KnowledgeGraphValidationError([
      {
        path: propertyPath,
        reason: `Property length ${String(length)} exceeds maxPropertyLength (${String(limits.maxPropertyLength)}).`,
      },
    ]);
  }
}

export function assertBatchSizeWithinLimit(
  count: number,
  limits: KnowledgeGraphLimits = DEFAULT_KNOWLEDGE_GRAPH_LIMITS,
): void {
  if (count > limits.maxBatchItems) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'batch.length',
        reason: `Batch size ${String(count)} exceeds maxBatchItems (${String(limits.maxBatchItems)}).`,
      },
    ]);
  }
}

/** Se llama mientras se carga, antes de agotar la memoria. */
export function assertGraphSizeWithinLimit(
  operation: string,
  elements: number,
  maxGraphElements: number = DEFAULT_KNOWLEDGE_GRAPH_LIMITS.maxGraphElements,
): void {
  if (elements > maxGraphElements) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'graph.elements',
        reason: `${operation} needs the whole graph in memory and it exceeds maxGraphElements (${String(maxGraphElements)}). Narrow the query, process it with graph.partitions(), or raise the limit.`,
      },
    ]);
  }
}

function collectLongStrings(
  value: unknown,
  path: string,
  maxLength: number,
  issues: ValidationIssue[],
): void {
  if (typeof value === 'string') {
    if (value.length > maxLength) {
      issues.push({
        path,
        reason: `Property length ${String(value.length)} exceeds maxPropertyLength (${String(maxLength)}).`,
      });
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      collectLongStrings(item, `${path}[${String(index)}]`, maxLength, issues);
    }
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      collectLongStrings(item, `${path}.${key}`, maxLength, issues);
    }
  }
}

/**
 * Comprueba los textos de una entidad, también los anidados. `content` queda fuera:
 * es texto documental y lo acota `maxDocumentBytes`.
 */
export function assertEntityWithinLimits(
  entity: object,
  limits: KnowledgeGraphLimits = DEFAULT_KNOWLEDGE_GRAPH_LIMITS,
): void {
  const issues: ValidationIssue[] = [];
  const fields = entity as Readonly<Record<string, unknown>>;
  for (const field of ['label', 'aliases', 'properties', 'metadata']) {
    collectLongStrings(fields[field], field, limits.maxPropertyLength, issues);
  }
  if (issues.length > 0) {
    throw new KnowledgeGraphValidationError(issues);
  }
}
