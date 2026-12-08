import {
  createGraphAdapter,
  debounce,
  edgeEmphasis,
  EMPTY_HIGHLIGHT,
  extendAdapter,
  nodeEmphasis,
  nodePosition,
  type AdapterHighlight,
  type GraphAdapter,
  type NodeEmphasis,
  type RenderBackend,
} from '@caeher/knowledge-graph-adapter-core';
import type {
  GraphView,
  GraphViewCommunity,
  GraphViewEdge,
  GraphViewNode,
} from '@caeher/knowledge-graph-graph-view';
import cytoscape from 'cytoscape';

import { communityKey, edgeKey, nodeKey } from './keys.js';
import { cytoscapeStylesheet } from './stylesheet.js';

const VIEWPORT_DEBOUNCE_MS = 150;
const FIT_PADDING = 30;
const EMPHASIS_CLASSES: readonly NodeEmphasis[] = [
  'selected',
  'hovered',
  'highlighted',
  'dimmed',
];

export interface CytoscapeAdapterOptions {
  /**
   * Instancia propia. El adaptador añade y retira sus elementos, pero no la destruye ni
   * cambia su hoja de estilo.
   */
  readonly cy?: cytoscape.Core | undefined;
  readonly container?: HTMLElement | undefined;
  /** Reglas que se aplican después de las del adaptador. */
  readonly style?: cytoscape.StylesheetJson | undefined;
  /** Dibuja cada comunidad como un nodo que contiene a sus miembros. Por defecto `true`. */
  readonly compoundCommunities?: boolean | undefined;
}

export interface CytoscapeAdapter extends GraphAdapter {
  readonly cy: cytoscape.Core;
}

const classFor = (emphasis: NodeEmphasis): string => `kg-${emphasis}`;

function nodeData(view: GraphView, node: GraphViewNode) {
  const visual = view.visuals.nodes[node.id];
  return {
    kgId: node.id,
    type: node.type,
    label: visual?.label ?? '',
    color: visual?.fill ?? '#999999',
    // El tamaño de la vista es un radio y Cytoscape espera el diámetro.
    size: 2 * (visual?.size ?? 5),
  };
}

function edgeData(view: GraphView, edge: GraphViewEdge) {
  const visual = view.visuals.edges[edge.id];
  return {
    kgId: edge.id,
    type: edge.type,
    directed: edge.directed,
    label: visual?.label ?? '',
    color: visual?.stroke ?? '#cccccc',
    width: visual?.thickness ?? 1,
    lineStyle: visual?.strokeStyle ?? 'solid',
    arrow: edge.directed ? 'triangle' : 'none',
  };
}

export function createCytoscapeAdapter(
  options: CytoscapeAdapterOptions = {},
): CytoscapeAdapter {
  const compound = options.compoundCommunities ?? true;
  const owned = options.cy === undefined;
  const cy =
    options.cy ??
    cytoscape({
      container: options.container ?? null,
      // La selección pertenece al controlador.
      autounselectify: true,
      boxSelectionEnabled: false,
      style: [...cytoscapeStylesheet(), ...(options.style ?? [])],
    });
  let highlight: AdapterHighlight = EMPTY_HIGHLIGHT;
  /** Hasta que alguien elige un encuadre, el grafo se ajusta al contenedor. */
  let autoFit = true;
  let programmatic = false;
  const move = (change: () => void): void => {
    programmatic = true;
    try {
      change();
    } finally {
      programmatic = false;
    }
  };

  const fit = (): void => {
    if (autoFit && cy.nodes('.kg-node').nonempty()) {
      move(() => {
        cy.fit(undefined, FIT_PADDING);
      });
    }
  };
  const element = (key: string) => cy.getElementById(key);
  const communities = (view: GraphView): readonly GraphViewCommunity[] =>
    compound ? view.elements.communities : [];

  /** Un nodo pertenece a una sola caja: la comunidad que indica la propia vista. */
  const parentOf = (
    node: GraphViewNode,
    available: ReadonlySet<string>,
  ): string | null =>
    node.communityId !== undefined && available.has(node.communityId)
      ? communityKey(node.communityId)
      : null;

  const syncNodes = (
    view: GraphView,
    ids: ReadonlySet<string>,
    available: ReadonlySet<string>,
  ): void => {
    for (const node of view.elements.nodes) {
      const parent = parentOf(node, available);
      const existing = element(nodeKey(node.id));
      if (existing.empty()) {
        const { x, y } = nodePosition(view, node.id);
        cy.add({
          group: 'nodes',
          classes: 'kg-node',
          data: {
            id: nodeKey(node.id),
            ...(parent === null ? {} : { parent }),
            ...nodeData(view, node),
          },
          position: { x, y },
        });
        continue;
      }
      if (
        ((existing.data('parent') as string | undefined) ?? null) !== parent
      ) {
        existing.move({ parent });
      }
      if (ids.has(node.id)) {
        existing.data(nodeData(view, node));
        const { x, y } = nodePosition(view, node.id);
        existing.position({ x, y });
      }
    }
  };
  const syncEdges = (view: GraphView, ids: ReadonlySet<string>): void => {
    for (const edge of view.elements.edges) {
      const existing = element(edgeKey(edge.id));
      if (existing.empty()) {
        cy.add({
          group: 'edges',
          classes: 'kg-edge',
          data: {
            id: edgeKey(edge.id),
            source: nodeKey(edge.source),
            target: nodeKey(edge.target),
            ...edgeData(view, edge),
          },
        });
      } else if (ids.has(edge.id)) {
        existing.data(edgeData(view, edge));
      }
    }
  };

  const backend: RenderBackend = {
    name: 'cytoscape',
    capabilities: [
      '2d',
      'viewport',
      'node-drag',
      ...(compound ? ['compound-communities' as const] : []),
    ],
    apply(view, diff) {
      cy.batch(() => {
        for (const id of [...diff.edgesRemoved, ...diff.edgesUpdated]) {
          element(edgeKey(id)).remove();
        }
        const used = new Set(
          view.elements.nodes.flatMap((node) => node.communityId ?? []),
        );
        const available = new Set<string>();
        for (const community of communities(view)) {
          if (!used.has(community.id)) {
            continue;
          }
          available.add(community.id);
          const key = communityKey(community.id);
          const data = { kgId: community.id, label: community.label ?? '' };
          const existing = element(key);
          if (existing.empty()) {
            cy.add({
              group: 'nodes',
              classes: 'kg-community',
              data: { id: key, ...data },
            });
          } else {
            existing.data(data);
          }
        }
        for (const id of diff.nodesRemoved) {
          element(nodeKey(id)).remove();
        }
        syncNodes(
          view,
          new Set([
            ...diff.nodesUpdated,
            ...diff.nodesMoved,
            ...diff.nodesRestyled,
          ]),
          available,
        );
        // Eliminar una caja elimina a sus hijos: antes se sacan todos.
        cy.nodes('.kg-community')
          .filter((box) => !available.has(box.data('kgId') as string))
          .remove();
        syncEdges(view, new Set(diff.edgesRestyled));
      });
      fit();
    },
    highlight(next, changed) {
      highlight = next;
      cy.batch(() => {
        for (const id of changed) {
          const node = element(nodeKey(id));
          node.removeClass(EMPHASIS_CLASSES.map(classFor).join(' '));
          const emphasis = nodeEmphasis(highlight, id);
          if (emphasis !== 'normal') {
            node.addClass(classFor(emphasis));
          }
          node.connectedEdges().forEach((edge) => {
            const value = edgeEmphasis(highlight, {
              source: edge.source().data('kgId') as string,
              target: edge.target().data('kgId') as string,
            });
            edge.toggleClass(classFor('highlighted'), value === 'highlighted');
            edge.toggleClass(classFor('dimmed'), value === 'dimmed');
          });
        }
      });
    },
    setViewport({ x, y, zoom }) {
      autoFit = false;
      move(() => {
        cy.viewport({
          zoom,
          pan: { x: cy.width() / 2 - x * zoom, y: cy.height() / 2 - y * zoom },
        });
      });
    },
    connect(emit) {
      const onTapNode = (event: cytoscape.EventObject): void => {
        const original = event.originalEvent as MouseEvent | undefined;
        emit({
          type: 'node-click',
          nodeId: event.target.data('kgId') as string,
          additive:
            original?.ctrlKey === true ||
            original?.metaKey === true ||
            original?.shiftKey === true,
        });
      };
      const onTap = (event: cytoscape.EventObject): void => {
        if (event.target === cy) {
          emit({ type: 'background-click' });
        }
      };
      const onOver = (event: cytoscape.EventObject): void => {
        emit({
          type: 'node-hover',
          nodeId: event.target.data('kgId') as string,
        });
      };
      const onOut = (): void => {
        emit({ type: 'node-hover', nodeId: null });
      };
      const onDrag = (event: cytoscape.EventObject): void => {
        autoFit = false;
        const { x, y } = (event.target as cytoscape.NodeSingular).position();
        emit({
          type: 'node-drag-end',
          nodeId: event.target.data('kgId') as string,
          position: { x, y },
        });
      };
      const emitViewport = debounce(() => {
        const zoom = cy.zoom();
        const pan = cy.pan();
        emit({
          type: 'viewport-change',
          viewport: {
            x: (cy.width() / 2 - pan.x) / zoom,
            y: (cy.height() / 2 - pan.y) / zoom,
            zoom,
          },
        });
      }, VIEWPORT_DEBOUNCE_MS);
      const onViewport = (): void => {
        if (!programmatic) {
          autoFit = false;
          emitViewport(undefined);
        }
      };
      cy.on('tap', '.kg-node', onTapNode);
      cy.on('tap', onTap);
      cy.on('mouseover', '.kg-node', onOver);
      cy.on('mouseout', '.kg-node', onOut);
      cy.on('dragfree', '.kg-node', onDrag);
      cy.on('viewport', onViewport);
      cy.on('resize', fit);
      return () => {
        cy.off('tap', '.kg-node', onTapNode);
        cy.off('tap', onTap);
        cy.off('mouseover', '.kg-node', onOver);
        cy.off('mouseout', '.kg-node', onOut);
        cy.off('dragfree', '.kg-node', onDrag);
        cy.off('viewport', onViewport);
        cy.off('resize', fit);
        emitViewport.cancel();
      };
    },
    dispose() {
      if (owned) {
        cy.destroy();
      } else {
        cy.elements('.kg-node, .kg-edge, .kg-community').remove();
      }
    },
  };
  return extendAdapter(createGraphAdapter(backend), { cy });
}
