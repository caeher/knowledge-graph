import {
  KnowledgeGraphValidationError,
  type ValidationIssue,
} from '@caeher/knowledge-graph-contracts';

export function pipelineValidationIssue(
  reason: string,
  path = '',
): ValidationIssue {
  return { path, reason };
}

export function throwPipelineValidation(reason: string, path = ''): never {
  throw new KnowledgeGraphValidationError([
    pipelineValidationIssue(reason, path),
  ]);
}
