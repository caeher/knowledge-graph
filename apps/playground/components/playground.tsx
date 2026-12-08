'use client';

import type { GraphSnapshot } from '@caeher/knowledge-graph-graph-model';
import { createInteractionController } from '@caeher/knowledge-graph-interaction-controller';
import dynamic from 'next/dynamic';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';

import { getJson } from '@/lib/api';
import type { GraphResponse } from '@/lib/api-types';
import { startLayout } from '@/lib/compute-layout';
import {
  DEFAULT_SETTINGS,
  type RendererId,
  type ViewSettings,
} from '@/lib/view-settings';

import { ConfigPanel } from './config-panel';
import { DataPanel } from './data-panel';
import { DetailsPanel } from './details-panel';
import { EditPanel } from './edit-panel';
import { ExplorePanel } from './explore-panel';
import { Problem } from './ui';
import { useAction } from './use-action';
import { useInteraction } from './use-interaction';

// Las bibliotecas de dibujo necesitan el navegador.
const GraphCanvas = dynamic(
  async () => (await import('./graph-canvas')).GraphCanvas,
  { ssr: false },
);

const TABS = [
  ['data', 'Datos'],
  ['explore', 'Explorar'],
  ['edit', 'Editar'],
  ['config', 'Configuración'],
] as const;

type Tab = (typeof TABS)[number][0];

/** La estructura interna de los documentos añade ruido al primer vistazo. */
const HIDDEN_TYPES: ReadonlySet<string> = new Set(['chunk', 'section']);

function Legend({ renderer }: { renderer: RendererId }) {
  // Estos renderers no dibujan trazos discontinuos.
  const faint = renderer === 'sigma' || renderer === 'three';
  return (
    <ul
      aria-label="Leyenda"
      className="pointer-events-none absolute bottom-3 left-3 space-y-1 rounded-md border border-line bg-panel px-3 py-2 text-xs"
    >
      {[
        { label: 'Relación explícita', inferred: false },
        { label: '≈ Relación inferida', inferred: true },
      ].map(({ label, inferred }) => (
        <li key={label} className="flex items-center gap-2">
          <svg width="28" height="6" aria-hidden>
            <line
              x2="28"
              y1="3"
              y2="3"
              stroke="currentColor"
              strokeWidth={inferred ? 1 : 2}
              strokeDasharray={inferred && !faint ? '5 4' : undefined}
              opacity={inferred && faint ? 0.45 : 1}
            />
          </svg>
          {label}
        </li>
      ))}
      <li className="text-muted">Más grande: más central en el grafo</li>
    </ul>
  );
}

export function Playground() {
  const [controller] = useState(() => createInteractionController());
  const [snapshot, setSnapshot] = useState<GraphSnapshot>();
  const [tab, setTab] = useState<Tab>('data');
  const [settings, setSettings] = useState<ViewSettings>(DEFAULT_SETTINGS);
  const [hiddenTypes, setHiddenTypes] = useState(HIDDEN_TYPES);
  const [layoutEpoch, setLayoutEpoch] = useState(0);
  const selectedId = useInteraction(controller, (state) =>
    state.selection.at(-1),
  );
  const details = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLElement>(null);
  const { problem, run, dismiss } = useAction();

  const refresh = useCallback(
    () =>
      run(async () => {
        setSnapshot((await getJson<GraphResponse>('/api/graph')).snapshot);
      }),
    [run],
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
      setSettings((current) => ({ ...current, theme: 'dark' }));
    }
  }, []);
  useEffect(() => {
    document.documentElement.dataset['theme'] = settings.theme;
  }, [settings.theme]);

  const { layout, spacing } = settings;
  const { nodeSize } = settings;
  const layoutKey = `${layout}/${String(spacing)}/${String(layoutEpoch)}`;
  const lastLayoutKey = useRef<string>(undefined);
  const size = useRef(nodeSize);
  size.current = nodeSize;
  useEffect(() => {
    if (snapshot === undefined) {
      return;
    }
    controller.setGraph(snapshot);
    const types = new Set(snapshot.nodes.map(({ type }) => type));
    const visible = [...types].filter((type) => !hiddenTypes.has(type));
    controller.dispatch({
      type: 'set-filters',
      filters: { nodeTypes: visible },
    });
    const nodes = snapshot.nodes.filter(({ type }) => !hiddenTypes.has(type));
    const ids = new Set(nodes.map(({ id }) => id));
    // Solo se recoloca todo si cambia la disposición; los datos nuevos buscan su hueco.
    const keep = lastLayoutKey.current === layoutKey;
    lastLayoutKey.current = layoutKey;
    const simulation = startLayout(
      {
        ...snapshot,
        nodes,
        edges: snapshot.edges.filter(
          ({ source, target }) => ids.has(source) && ids.has(target),
        ),
      },
      {
        settings: { layout, spacing, nodeSize: size.current },
        previous: keep ? controller.getSnapshot().positions : undefined,
        onPositions: ({ nodes: positions }) => {
          controller.setPositions({
            nodes: {
              ...controller.getSnapshot().positions.nodes,
              ...positions,
            },
          });
        },
      },
    );
    return () => {
      simulation.cancel();
    };
  }, [controller, snapshot, hiddenTypes, layout, spacing, layoutKey]);

  // Destacar el entorno del nodo elegido atenúa el resto.
  useEffect(() => {
    if (selectedId === undefined) {
      controller.dispatch({ type: 'highlight-neighbors', nodeIds: [] });
    } else {
      void controller.highlightNeighbors([selectedId]);
    }
  }, [controller, selectedId]);

  const select = (nodeId: string): void => {
    const type = snapshot?.nodes.find(({ id }) => id === nodeId)?.type;
    if (type !== undefined && hiddenTypes.has(type)) {
      setHiddenTypes(new Set([...hiddenTypes].filter((item) => item !== type)));
    }
    controller.dispatch({ type: 'select', nodeIds: [nodeId] });
  };
  const onTabKey = (event: KeyboardEvent): void => {
    const step =
      event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step !== 0) {
      const index = TABS.findIndex(([id]) => id === tab);
      const [next] = TABS[(index + step + TABS.length) % TABS.length]!;
      setTab(next);
      document.getElementById(`tab-${next}`)?.focus();
    }
  };
  const empty = snapshot?.nodes.length === 0;

  return (
    <div className="flex h-dvh flex-col md:flex-row">
      <aside
        aria-label="Controles"
        className="flex max-h-[45dvh] shrink-0 flex-col border-line bg-panel max-md:border-b md:max-h-none md:w-88 md:border-r"
      >
        <h1 className="p-4 pb-2 text-base font-semibold">Knowledge Graph</h1>
        <div
          role="tablist"
          aria-label="Paneles"
          onKeyDown={onTabKey}
          className="flex gap-0.5 border-b border-line px-2 pb-2"
        >
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls="panel"
              tabIndex={tab === id ? 0 : -1}
              onClick={() => {
                setTab(id);
              }}
              className="cursor-pointer rounded-md px-2.5 py-1.5 text-sm aria-selected:bg-hover aria-selected:font-medium"
            >
              {label}
            </button>
          ))}
        </div>
        <div
          id="panel"
          role="tabpanel"
          aria-labelledby={`tab-${tab}`}
          className="min-h-0 flex-1 overflow-y-auto"
        >
          {tab === 'data' && <DataPanel empty={empty} onChange={refresh} />}
          {tab === 'explore' && snapshot !== undefined && (
            <ExplorePanel
              controller={controller}
              snapshot={snapshot}
              settings={settings}
              hiddenTypes={hiddenTypes}
              onHiddenTypes={setHiddenTypes}
              onSettings={(change) => {
                setSettings((current) => ({ ...current, ...change }));
              }}
              onReset={() => {
                controller.dispatch({ type: 'reset' });
                setSettings(({ theme }) => ({ ...DEFAULT_SETTINGS, theme }));
                setHiddenTypes(HIDDEN_TYPES);
                setLayoutEpoch((epoch) => epoch + 1);
              }}
            />
          )}
          {tab === 'edit' && snapshot !== undefined && (
            <EditPanel
              snapshot={snapshot}
              selectedId={selectedId}
              onChange={refresh}
              onSelect={select}
            />
          )}
          {tab === 'config' && <ConfigPanel onChange={refresh} />}
        </div>
      </aside>
      <main ref={canvas} className="relative min-h-0 min-w-0 flex-1">
        <GraphCanvas
          controller={controller}
          settings={settings}
          onOpenDetails={() => details.current?.focus()}
        />
        <p aria-live="polite" className="sr-only">
          {snapshot?.nodes.find(({ id }) => id === selectedId)?.label}
        </p>
        {problem !== null && (
          <div className="absolute inset-x-4 top-4">
            <Problem problem={problem} onDismiss={dismiss} />
          </div>
        )}
        {empty ? (
          <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-muted">
            El grafo está vacío. Importe documentos o cree un nodo.
          </p>
        ) : (
          <Legend renderer={settings.renderer} />
        )}
      </main>
      {snapshot !== undefined && selectedId !== undefined && (
        <DetailsPanel
          ref={details}
          nodeId={selectedId}
          snapshot={snapshot}
          onSelect={select}
          onEdit={() => {
            setTab('edit');
          }}
          onClose={() => {
            controller.dispatch({ type: 'clear-selection' });
            canvas.current
              ?.querySelector<HTMLElement>('[role=application]')
              ?.focus();
          }}
        />
      )}
    </div>
  );
}
