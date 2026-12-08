import { getContext, setContext } from 'svelte';
import type { InteractionController } from '@caeher/knowledge-graph-interaction-controller';

const CONTROLLER_KEY = Symbol('knowledge-graph.interaction-controller');

/** Lo comparte con el componente actual y sus descendientes. */
export function setInteractionController(
  controller: InteractionController,
): InteractionController {
  return setContext(CONTROLLER_KEY, controller);
}

export function getInteractionController(): InteractionController {
  const controller = getContext<InteractionController | undefined>(
    CONTROLLER_KEY,
  );
  if (controller === undefined) {
    throw new Error(
      'No InteractionController provided. Use setInteractionController in a parent component.',
    );
  }
  return controller;
}
