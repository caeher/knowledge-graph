import { provide } from 'vue';
import type { App, Plugin } from 'vue';
import type { InteractionController } from '@caeher/knowledge-graph-interaction-controller';

import { interactionControllerKey } from './keys.js';

export function provideInteractionController(
  controller: InteractionController,
): void {
  provide(interactionControllerKey, controller);
}

export function createInteractionPlugin(
  controller: InteractionController,
): Plugin {
  return {
    install(app: App): void {
      app.provide(interactionControllerKey, controller);
    },
  };
}
