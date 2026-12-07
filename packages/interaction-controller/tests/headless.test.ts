import { describe, expect, it } from 'vitest';

import { createInteractionController } from '../src/index.js';
import { sampleGraph } from './fixtures.js';

const FRAMEWORKS = [
  'react',
  'vue',
  'svelte',
  'angular',
  'preact',
  'solid-js',
] as const;

describe('headless interaction', () => {
  it('runs in Node without DOM, hooks or a reactivity system', async () => {
    expect('document' in globalThis).toBe(false);
    expect('HTMLElement' in globalThis).toBe(false);
    const controller = createInteractionController({ graph: sampleGraph() });
    controller.dispatch({ type: 'select', nodeIds: ['n-a'] });
    await controller.highlightNeighbors(['n-a']);
    expect(controller.getSnapshot().selection).toEqual(['n-a']);
    expect(controller.getSnapshot().highlightedNeighbors).toEqual(['n-b']);
    const serialized = controller.serialize();
    for (const name of FRAMEWORKS) {
      expect(serialized.toLowerCase()).not.toContain(name);
    }
    expect(serialized).not.toMatch(/useState|useRef|createSignal|ref\(/);
  });
});
