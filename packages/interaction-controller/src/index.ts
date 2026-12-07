export { createInteractionController } from './create-interaction-controller.js';
export type {
  CreateInteractionControllerOptions,
  InteractionController,
} from './create-interaction-controller.js';
export {
  DEFAULT_FILTERS,
  DEFAULT_INTERACTION_STATE,
  DEFAULT_VIEWPORT,
  INTERACTION_STATE_VERSION,
} from './defaults.js';
export { shallowEqual } from './equals.js';
export { reduceInteractionState } from './reduce.js';
export {
  deserializeInteractionState,
  parseInteractionState,
  serializeInteractionState,
} from './serialize.js';
export type { SerializedInteractionView } from './serialize.js';
export type {
  InteractionAction,
  InteractionFilters,
  InteractionGraphCatalog,
  InteractionState,
  InteractionViewport,
  SelectorEquals,
  Unsubscribe,
} from './types.js';
