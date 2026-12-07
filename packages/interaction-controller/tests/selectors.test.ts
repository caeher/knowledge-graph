import { describe, expect, it, vi } from 'vitest';

import { createInteractionController } from '../src/index.js';

describe('selectors', () => {
  it('does not notify a selector when its value is unchanged', () => {
    const controller = createInteractionController();
    const onSelection = vi.fn();
    const onHover = vi.fn();
    controller.select((state) => state.selection, onSelection);
    controller.select((state) => state.hoveredNodeId, onHover);

    controller.dispatch({ type: 'select', nodeIds: ['n-a'] });
    expect(onSelection).toHaveBeenCalledTimes(1);
    expect(onSelection).toHaveBeenCalledWith(['n-a']);
    expect(onHover).not.toHaveBeenCalled();

    controller.dispatch({ type: 'hover', nodeId: 'n-b' });
    expect(onSelection).toHaveBeenCalledTimes(1);
    expect(onHover).toHaveBeenCalledTimes(1);
    expect(onHover).toHaveBeenCalledWith('n-b');

    controller.dispatch({ type: 'hover', nodeId: 'n-b' });
    expect(onHover).toHaveBeenCalledTimes(1);

    controller.dispatch({ type: 'set-viewport', viewport: { zoom: 3 } });
    expect(onSelection).toHaveBeenCalledTimes(1);
    expect(onHover).toHaveBeenCalledTimes(1);
  });

  it('uses shallow equality so equivalent selector objects stay quiet', () => {
    const controller = createInteractionController();
    const listener = vi.fn();
    controller.select(
      (state) => ({
        selected: state.selection,
        depth: state.depth,
      }),
      listener,
    );
    controller.dispatch({ type: 'select', nodeIds: ['n-a'] });
    expect(listener).toHaveBeenCalledTimes(1);
    controller.dispatch({ type: 'hover', nodeId: 'n-a' });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
