import type {
  AnyStageDefinition,
  StageDefinition,
  StageInputBag,
} from './types.js';

const DEFAULT_ERROR_POLICY = 'stop' as const;

/** Declara una etapa con entradas y salidas tipadas. */
export function defineStage<TInput extends StageInputBag, TOutput>(
  definition: StageDefinition<TInput, TOutput>,
): StageDefinition<TInput, TOutput> {
  return Object.freeze({
    ...definition,
    onError: definition.onError ?? DEFAULT_ERROR_POLICY,
  });
}

/** Convierte una etapa tipada al tipo erasure usado por el motor. */
export function asAnyStageDefinition<TInput extends StageInputBag, TOutput>(
  stage: StageDefinition<TInput, TOutput>,
): AnyStageDefinition {
  // El motor construye la entrada con las dependencias que declara la propia etapa.
  return stage as unknown as AnyStageDefinition;
}
