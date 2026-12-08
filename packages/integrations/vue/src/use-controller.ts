import { inject } from 'vue';
import type { InteractionController } from '@caeher/knowledge-graph-interaction-controller';

import { interactionControllerKey, missingControllerError } from './keys.js';

export function useInteractionController(): InteractionController {
  const controller = inject(interactionControllerKey, undefined);
  if (controller === undefined) {
    throw missingControllerError();
  }
  return controller;
}
