import { useContext } from 'react';
import type { InteractionController } from '@caeher/knowledge-graph-interaction-controller';

import {
  InteractionControllerContext,
  missingControllerError,
} from './context.js';

export function useInteractionController(): InteractionController {
  const controller = useContext(InteractionControllerContext);
  if (controller === null) {
    throw missingControllerError();
  }
  return controller;
}
