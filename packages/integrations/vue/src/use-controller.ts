import { inject } from 'vue';
import type { InteractionController } from '@knowledge-graph/interaction-controller';

import { interactionControllerKey, missingControllerError } from './keys.js';

export function useInteractionController(): InteractionController {
  const controller = inject(interactionControllerKey);
  if (controller === undefined) {
    throw missingControllerError();
  }
  return controller;
}
