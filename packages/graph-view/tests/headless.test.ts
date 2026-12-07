import { describe, expect, it } from 'vitest';

import { createGraphView } from '../src/index.js';
import { sampleSnapshot } from './fixtures.js';

const BROWSER_GLOBALS = [
  'document',
  'HTMLCanvasElement',
  'SVGElement',
  'WebGLRenderingContext',
  'WebGL2RenderingContext',
] as const;

describe('headless visual model', () => {
  it('computes a view without DOM, Canvas, SVG or WebGL', () => {
    for (const name of BROWSER_GLOBALS) {
      expect(name in globalThis).toBe(false);
    }
    const view = createGraphView({ snapshot: sampleSnapshot() });
    expect(view.elements.nodes).toHaveLength(3);
    expect(view.visuals.nodes['n-a']).toBeDefined();
    expect(JSON.stringify(view)).not.toMatch(
      /canvas|svg|webgl|react|vue|svelte|angular/i,
    );
  });
});
