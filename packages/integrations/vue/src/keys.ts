import type { InjectionKey } from 'vue';
import type { InteractionController } from '@caeher/knowledge-graph-interaction-controller';

export const interactionControllerKey: InjectionKey<InteractionController> =
  Symbol('knowledge-graph.interaction-controller');

export function missingControllerError(): Error {
  return new Error(
    'No InteractionController provided. Use createInteractionPlugin or provideInteractionController.',
  );
}
