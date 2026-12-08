import { createElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import type { InteractionController } from '@caeher/knowledge-graph-interaction-controller';

import { InteractionControllerContext } from './context.js';

export interface InteractionProviderProps {
  readonly controller: InteractionController;
  readonly children?: ReactNode;
}

export function InteractionProvider(
  props: InteractionProviderProps,
): ReactElement {
  return createElement(
    InteractionControllerContext.Provider,
    { value: props.controller },
    props.children,
  );
}
