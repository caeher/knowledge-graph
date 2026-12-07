import type { AnyStageDefinition } from './types.js';
import { throwPipelineValidation } from './validation-issues.js';
import { validatePipelineDefinition } from './validate-pipeline.js';

export interface PipelineDefinition {
  readonly id: string;
  readonly stages: readonly AnyStageDefinition[];
  readonly omittedStageIds: readonly string[];
}

export interface CreatePipelineOptions {
  readonly id: string;
  readonly stages: readonly AnyStageDefinition[];
  readonly omittedStageIds?: readonly string[] | undefined;
}

/** Crea una definición de pipeline validando ids únicos de etapa. */
export function createPipelineDefinition(
  options: CreatePipelineOptions,
): PipelineDefinition {
  const pipeline: PipelineDefinition = Object.freeze({
    id: options.id,
    stages: Object.freeze([...options.stages]),
    omittedStageIds: Object.freeze([...(options.omittedStageIds ?? [])]),
  });
  assertUniqueStageIds(pipeline.stages);
  validatePipelineDefinition(pipeline);
  return pipeline;
}

export function insertStage(
  pipeline: PipelineDefinition,
  stage: AnyStageDefinition,
  position?: number | undefined,
): PipelineDefinition {
  assertUniqueStageIds([stage]);
  if (pipeline.stages.some((existing) => existing.id === stage.id)) {
    throwPipelineValidation(
      `Stage "${stage.id}" already exists in pipeline "${pipeline.id}".`,
      `stages.${stage.id}`,
    );
  }
  const next = [...pipeline.stages];
  const index =
    position === undefined
      ? next.length
      : normalizeIndex(position, next.length, 'insert');
  next.splice(index, 0, stage);
  return createPipelineDefinition({
    id: pipeline.id,
    stages: next,
    omittedStageIds: pipeline.omittedStageIds,
  });
}

export function replaceStage(
  pipeline: PipelineDefinition,
  stageId: string,
  stage: AnyStageDefinition,
): PipelineDefinition {
  assertUniqueStageIds([stage]);
  const index = pipeline.stages.findIndex(
    (existing) => existing.id === stageId,
  );
  if (index === -1) {
    throwPipelineValidation(
      `Stage "${stageId}" not found in pipeline "${pipeline.id}".`,
      `stages.${stageId}`,
    );
  }
  if (
    stage.id !== stageId &&
    pipeline.stages.some((existing) => existing.id === stage.id)
  ) {
    throwPipelineValidation(
      `Stage "${stage.id}" already exists in pipeline "${pipeline.id}".`,
      `stages.${stage.id}`,
    );
  }
  const next = [...pipeline.stages];
  next[index] = stage;
  const omitted = pipeline.omittedStageIds.filter((id) => id !== stageId);
  return createPipelineDefinition({
    id: pipeline.id,
    stages: next,
    omittedStageIds: omitted,
  });
}

export function omitStage(
  pipeline: PipelineDefinition,
  stageId: string,
): PipelineDefinition {
  if (!pipeline.stages.some((stage) => stage.id === stageId)) {
    throwPipelineValidation(
      `Stage "${stageId}" not found in pipeline "${pipeline.id}".`,
      `stages.${stageId}`,
    );
  }
  const omitted = new Set(pipeline.omittedStageIds);
  omitted.add(stageId);
  return createPipelineDefinition({
    id: pipeline.id,
    stages: pipeline.stages,
    omittedStageIds: [...omitted],
  });
}

export function reorderStages(
  pipeline: PipelineDefinition,
  stageIds: readonly string[],
): PipelineDefinition {
  const active = activeStages(pipeline);
  if (
    stageIds.length !== active.length ||
    new Set(stageIds).size !== stageIds.length
  ) {
    throwPipelineValidation(
      'Reorder must list every active stage exactly once.',
      'stages',
    );
  }
  const byId = new Map(active.map((stage) => [stage.id, stage] as const));
  const next: AnyStageDefinition[] = [];
  for (const stageId of stageIds) {
    const stage = byId.get(stageId);
    if (!stage) {
      throwPipelineValidation(
        `Unknown or omitted stage "${stageId}" in reorder list.`,
        `stages.${stageId}`,
      );
    }
    next.push(stage);
  }
  return createPipelineDefinition({
    id: pipeline.id,
    // Las omitidas se conservan al final para poder reincorporarlas.
    stages: [
      ...next,
      ...pipeline.stages.filter((stage) => !byId.has(stage.id)),
    ],
    omittedStageIds: pipeline.omittedStageIds,
  });
}

export function activeStages(
  pipeline: PipelineDefinition,
): readonly AnyStageDefinition[] {
  const omitted = new Set(pipeline.omittedStageIds);
  return pipeline.stages.filter((stage) => !omitted.has(stage.id));
}

function assertUniqueStageIds(stages: readonly AnyStageDefinition[]): void {
  const seen = new Set<string>();
  for (const stage of stages) {
    if (seen.has(stage.id)) {
      throwPipelineValidation(
        `Duplicate stage id "${stage.id}".`,
        `stages.${stage.id}`,
      );
    }
    seen.add(stage.id);
  }
}

function normalizeIndex(
  position: number,
  length: number,
  action: 'insert',
): number {
  if (!Number.isInteger(position) || position < 0 || position > length) {
    throwPipelineValidation(
      `Invalid ${action} position ${String(position)} for ${String(length)} stages.`,
      'stages',
    );
  }
  return position;
}
