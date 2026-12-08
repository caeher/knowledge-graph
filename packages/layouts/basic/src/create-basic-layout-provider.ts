import type { ProcessingContext } from '@caeher/knowledge-graph-contracts';
import type { EventBus } from '@caeher/knowledge-graph-event-system';

import { cancelLayoutStep, assertLayoutActive } from './cancel.js';
import type { LayoutProvider } from './layout-provider.js';
import type {
  GraphLayout,
  LayoutComputeInput,
  LayoutStepState,
} from './layout-types.js';
import { LAYOUT_CAPABILITIES } from './layout-types.js';
import {
  algorithmNeedsStructure,
  runAlgorithm,
  structureOnly,
} from './run-algorithm.js';

export interface CreateBasicLayoutProviderOptions {
  readonly name?: string;
  readonly version?: string;
  readonly events?: EventBus;
}

function emitComputed(
  events: EventBus | undefined,
  input: LayoutComputeInput,
  ctx: ProcessingContext,
  layout: GraphLayout,
  durationMs: number,
): void {
  if (events === undefined) {
    return;
  }
  events.emit('layout:computed', {
    layoutId: ctx.executionId,
    algorithm: input.algorithm,
    nodeCount: Object.keys(layout.positions).length,
    durationMs,
  });
}

function placedState(
  layout: GraphLayout,
  iteration: number,
  structure: LayoutStepState['structure'],
  elapsedMs: number,
): LayoutStepState {
  const state: LayoutStepState = {
    iteration,
    done: true,
    cancelled: false,
    phase: 'placed',
    elapsedMs,
    layout,
  };
  if (structure !== undefined) {
    return { ...state, structure };
  }
  return state;
}

export function createBasicLayoutProvider(
  options: CreateBasicLayoutProviderOptions = {},
): LayoutProvider {
  const name = options.name ?? 'basic';
  const version = options.version ?? '1.0.0';
  const events = options.events;

  const provider: LayoutProvider = {
    name,
    version,
    kind: 'layout',
    capabilities: LAYOUT_CAPABILITIES,
    execution: 'local',
    async step(
      input: LayoutComputeInput,
      ctx: ProcessingContext,
      state?: LayoutStepState,
    ): Promise<LayoutStepState> {
      const started = performance.now();
      assertLayoutActive(ctx.signal, state);
      if (state?.done === true) {
        return state;
      }
      if (state === undefined && algorithmNeedsStructure(input.algorithm)) {
        const structured = structureOnly(input);
        return {
          iteration: 0,
          done: false,
          cancelled: false,
          phase: 'structure',
          elapsedMs: performance.now() - started,
          layout: structured.layout,
          structure: structured.structure,
        };
      }
      const layout = runAlgorithm(input, state?.structure);
      const next = placedState(
        layout,
        (state?.iteration ?? -1) + 1,
        state?.structure,
        (state?.elapsedMs ?? 0) + performance.now() - started,
      );
      emitComputed(events, input, ctx, layout, next.elapsedMs);
      return next;
    },
    async compute(
      input: LayoutComputeInput,
      ctx: ProcessingContext,
    ): Promise<GraphLayout> {
      let current = await provider.step(input, ctx);
      while (!current.done) {
        current = await provider.step(input, ctx, current);
      }
      return current.layout;
    },
    cancel: cancelLayoutStep,
  };

  return provider;
}
