import {
  adapterFixture,
  ADAPTER_FIXTURE_POSITIONS,
  defineAdapterConformanceSuite,
} from '@caeher/knowledge-graph-adapter-core/testing';
import { createGraphView } from '@caeher/knowledge-graph-graph-view';
import cytoscape from 'cytoscape';
import { describe, expect, it, vi } from 'vitest';

import {
  communityKey,
  createCytoscapeAdapter,
  cytoscapeStylesheet,
  edgeKey,
  nodeKey,
} from '../src/index.js';

function createProbe() {
  const cy = cytoscape({
    headless: true,
    styleEnabled: true,
    style: cytoscapeStylesheet(),
  });
  let listeners = 0;
  const on = cy.on.bind(cy) as (...args: unknown[]) => cytoscape.Core;
  const off = cy.off.bind(cy) as (...args: unknown[]) => cytoscape.Core;
  vi.spyOn(cy, 'on').mockImplementation((...args: unknown[]) => {
    listeners += 1;
    return on(...args);
  });
  vi.spyOn(cy, 'off').mockImplementation((...args: unknown[]) => {
    listeners -= 1;
    return off(...args);
  });
  const adapter = createCytoscapeAdapter({ cy });
  const node = (id: string) => cy.getElementById(nodeKey(id));
  return {
    adapter,
    cy,
    nodeIds: () =>
      cy.nodes('.kg-node').map((item) => String(item.data('kgId'))),
    edges: () =>
      cy.edges('.kg-edge').map((edge) => ({
        id: String(edge.data('kgId')),
        source: String(edge.source().data('kgId')),
        target: String(edge.target().data('kgId')),
        directed: edge.data('arrow') === 'triangle',
      })),
    nodePosition: (id: string) => ({ ...node(id).position() }),
    nodeLabel: (id: string) =>
      (node(id).data('label') as string) === ''
        ? undefined
        : String(node(id).data('label')),
    isEmphasized: (id: string) => node(id).hasClass('kg-selected'),
    nodeHandle: (id: string) => node(id)[0],
    clickNode: (id: string, additive: boolean) => {
      node(id).emit({
        type: 'tap',
        originalEvent: { ctrlKey: additive },
      } as unknown as string);
    },
    hoverNode: (() => {
      let last = 'a';
      return (id: string | null): void => {
        if (id === null) {
          node(last).emit('mouseout');
        } else {
          last = id;
          node(id).emit('mouseover');
        }
      };
    })(),
    clickBackground: () => {
      cy.emit('tap');
    },
    dragNode: (id: string, { x, y }: { x: number; y: number }) => {
      node(id).position({ x, y });
      node(id).emit('dragfree');
    },
    viewport: () => ({
      x: (cy.width() / 2 - cy.pan().x) / cy.zoom(),
      y: (cy.height() / 2 - cy.pan().y) / cy.zoom(),
      zoom: cy.zoom(),
    }),
    async moveViewport({ x, y, zoom }: { x: number; y: number; zoom: number }) {
      cy.viewport({
        zoom,
        pan: { x: cy.width() / 2 - x * zoom, y: cy.height() / 2 - y * zoom },
      });
      await new Promise((resolve) => setTimeout(resolve, 200));
    },
    listenerCount: () => listeners,
    cleanup: () => {
      cy.destroy();
    },
  };
}

defineAdapterConformanceSuite({ name: 'cytoscape', create: createProbe });

describe('cytoscape', () => {
  const snapshot = adapterFixture();
  const view = createGraphView({
    snapshot,
    positions: ADAPTER_FIXTURE_POSITIONS,
  });

  it('agrupa los miembros de cada comunidad en un nodo compuesto', () => {
    const { adapter, cy } = createProbe();
    adapter.update(view);
    expect(cy.getElementById(nodeKey('a')).parent().first().id()).toBe(
      communityKey('uno'),
    );
    expect(cy.getElementById(nodeKey('raro:1 #.[x]')).isOrphan()).toBe(true);

    adapter.update(
      createGraphView({
        snapshot: {
          ...snapshot,
          communities: [{ ...snapshot.communities[1]!, memberNodeIds: ['a'] }],
        },
        positions: ADAPTER_FIXTURE_POSITIONS,
      }),
    );
    expect(cy.getElementById(communityKey('uno')).empty()).toBe(true);
    expect(cy.getElementById(nodeKey('b')).isOrphan()).toBe(true);
    expect(cy.getElementById(nodeKey('a')).parent().first().id()).toBe(
      communityKey('dos'),
    );
    // Cambiar de caja no mueve los nodos ni pierde sus relaciones.
    expect(cy.getElementById(nodeKey('a')).position()).toMatchObject({
      x: 0,
      y: 0,
    });
    expect(cy.edges('.kg-edge')).toHaveLength(snapshot.edges.length);
    cy.destroy();
  });

  it('una relación no dirigida no lleva flecha', () => {
    const { adapter, cy } = createProbe();
    adapter.update(view);
    expect(cy.getElementById(edgeKey('bc')).style('target-arrow-shape')).toBe(
      'none',
    );
    expect(cy.getElementById(edgeKey('ba')).style('target-arrow-shape')).toBe(
      'triangle',
    );
    cy.destroy();
  });

  it('no toca los elementos ajenos de una instancia propia', () => {
    const { adapter, cy } = createProbe();
    cy.add({ group: 'nodes', data: { id: 'propio' } });
    adapter.update(view);
    adapter.dispose();
    expect(cy.elements().map((item) => item.id())).toEqual(['propio']);
    cy.destroy();
  });
});
