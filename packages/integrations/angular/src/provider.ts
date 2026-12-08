import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID, type FactoryProvider } from '@angular/core';
import type { InteractionController } from '@caeher/knowledge-graph-interaction-controller';

import { InteractionService } from './interaction-service.js';

/** Sirve para toda la aplicación, una ruta o un componente. */
export function provideInteractionController(
  controller: InteractionController,
): FactoryProvider {
  return {
    provide: InteractionService,
    useFactory: () =>
      new InteractionService(
        controller,
        isPlatformBrowser(inject(PLATFORM_ID)),
      ),
  };
}
