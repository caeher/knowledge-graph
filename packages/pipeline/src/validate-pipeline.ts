import { KnowledgeGraphConfigurationError } from '@caeher/knowledge-graph-contracts';
import type { ProviderResolver } from '@caeher/knowledge-graph-contracts';

import { activeStages, type PipelineDefinition } from './pipeline-mutations.js';
import type { AnyStageDefinition } from './types.js';
import { throwPipelineValidation } from './validation-issues.js';

export interface ValidatePipelineOptions {
  readonly providers?: ProviderResolver | undefined;
}

/** Comprueba ciclos, dependencias ausentes y providers requeridos. */
export function validatePipelineDefinition(
  pipeline: PipelineDefinition,
  options?: ValidatePipelineOptions | undefined,
): void {
  const stages = activeStages(pipeline);
  const stageIds = new Set(stages.map((stage) => stage.id));

  for (const stage of stages) {
    for (const dependency of stage.dependsOn ?? []) {
      if (!stageIds.has(dependency)) {
        throwPipelineValidation(
          `Stage "${stage.id}" depends on missing stage "${dependency}".`,
          `stages.${stage.id}.dependsOn.${dependency}`,
        );
      }
    }
  }

  assertAcyclic(stages, pipeline.id);

  const resolver = options?.providers;
  if (resolver) {
    assertRequiredProviders(stages, resolver);
  }
}

function assertAcyclic(
  stages: readonly AnyStageDefinition[],
  pipelineId: string,
): void {
  const indegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();

  for (const stage of stages) {
    indegree.set(stage.id, 0);
    dependents.set(stage.id, []);
  }

  for (const stage of stages) {
    for (const dependency of stage.dependsOn ?? []) {
      indegree.set(stage.id, (indegree.get(stage.id) ?? 0) + 1);
      dependents.get(dependency)?.push(stage.id);
    }
  }

  const queue: string[] = [];
  for (const [stageId, count] of indegree) {
    if (count === 0) {
      queue.push(stageId);
    }
  }

  let visited = 0;
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) {
      break;
    }
    visited += 1;
    for (const next of dependents.get(current) ?? []) {
      const updated = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, updated);
      if (updated === 0) {
        queue.push(next);
      }
    }
  }

  if (visited !== stages.length) {
    throwPipelineValidation(
      `Pipeline "${pipelineId}" contains a cycle or unreachable stages.`,
      `pipeline.${pipelineId}`,
    );
  }
}

function assertRequiredProviders(
  stages: readonly AnyStageDefinition[],
  providers: ProviderResolver,
): void {
  for (const stage of stages) {
    for (const requirement of stage.requiresProviders ?? []) {
      try {
        providers.resolve(requirement.kind, requirement.name);
      } catch (error) {
        throw new KnowledgeGraphConfigurationError(
          `Stage "${stage.id}" requires provider kind "${requirement.kind}".`,
          {
            context: {
              stageId: stage.id,
              kind: requirement.kind,
              name: requirement.name,
              cause: error instanceof Error ? error.message : String(error),
            },
          },
        );
      }
    }
  }
}

/** Orden topológico de etapas activas (dependencias primero). */
export function topologicalStageOrder(
  stages: readonly AnyStageDefinition[],
): readonly AnyStageDefinition[] {
  const byId = new Map(stages.map((stage) => [stage.id, stage] as const));
  const indegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();

  for (const stage of stages) {
    indegree.set(stage.id, 0);
    dependents.set(stage.id, []);
  }

  for (const stage of stages) {
    for (const dependency of stage.dependsOn ?? []) {
      indegree.set(stage.id, (indegree.get(stage.id) ?? 0) + 1);
      dependents.get(dependency)?.push(stage.id);
    }
  }

  const queue: string[] = [];
  for (const [stageId, count] of indegree) {
    if (count === 0) {
      queue.push(stageId);
    }
  }

  const ordered: AnyStageDefinition[] = [];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) {
      break;
    }
    const stage = byId.get(current);
    if (stage) {
      ordered.push(stage);
    }
    for (const next of dependents.get(current) ?? []) {
      const updated = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, updated);
      if (updated === 0) {
        queue.push(next);
      }
    }
  }

  if (ordered.length !== stages.length) {
    throwPipelineValidation('Pipeline stage graph has a cycle.', 'stages');
  }

  return ordered;
}

/** Agrupa etapas en niveles paralelos respetando dependencias. */
export function stageExecutionLevels(
  stages: readonly AnyStageDefinition[],
): readonly (readonly AnyStageDefinition[])[] {
  const ordered = topologicalStageOrder(stages);
  const levelById = new Map<string, number>();

  for (const stage of ordered) {
    let level = 0;
    for (const dependency of stage.dependsOn ?? []) {
      const depLevel = levelById.get(dependency) ?? 0;
      level = Math.max(level, depLevel + 1);
    }
    levelById.set(stage.id, level);
  }

  const maxLevel = Math.max(0, ...levelById.values());
  const levels: AnyStageDefinition[][] = Array.from(
    { length: maxLevel + 1 },
    () => [],
  );

  for (const stage of ordered) {
    const level = levelById.get(stage.id) ?? 0;
    levels[level]?.push(stage);
  }

  return levels.map((level) => Object.freeze(level));
}
