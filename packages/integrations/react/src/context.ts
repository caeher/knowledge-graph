import { createContext } from 'react';
import type { InteractionController } from '@knowledge-graph/interaction-controller';

export const InteractionControllerContext =
  createContext<InteractionController | null>(null);

export function missingControllerError(): Error {
  return new Error(
    'No InteractionController in context. Wrap the tree with InteractionProvider.',
  );
}
