'use client';

import type { GraphSnapshot } from '@knowledge-graph/graph-model';
import { createInteractionController } from '@knowledge-graph/interaction-controller';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';

import { getJson } from '@/lib/api';
import type { GraphResponse } from '@/lib/api-types';
import { startLayout } from '@/lib/compute-layout';

import { ConfigPanel } from './config-panel';
import { DataPanel } from './data-panel';
import { EditPanel } from './edit-panel';
import { Problem } from './ui';
import { useAction } from './use-action';

// Las bibliotecas de dibujo necesitan el navegador.
const GraphCanvas = dynamic(
  async () => (await import('./graph-canvas')).GraphCanvas,
  { ssr: false },
);

const TABS = [
  ['data', 'Datos'],
  ['edit', 'Editar'],
  ['config', 'Configuración'],
] as const;

type Tab = (typeof TABS)[number][0];

export function Playground() {
  const [controller] = useState(() => createInteractionController());
  const [snapshot, setSnapshot] = useState<GraphSnapshot>();
  const [tab, setTab] = useState<Tab>('data');
  const [selectedId, setSelectedId] = useState<string>();
  const { problem, run, dismiss } = useAction();
  const layout = useRef<ReturnType<typeof startLayout>>(undefined);

  const refresh = useCallback(
    () =>
      run(async () => {
        const next = (await getJson<GraphResponse>('/api/graph')).snapshot;
        setSnapshot(next);
        controller.setGraph(next);
        layout.current?.cancel();
        layout.current = startLayout(
          next,
          controller.getSnapshot().positions,
          (positions) => controller.setPositions(positions),
        );
      }),
    [controller, run],
  );
  useEffect(() => {
    void refresh();
    return () => layout.current?.cancel();
  }, [refresh]);
  useEffect(
    () =>
      controller.select(
        (state) => state.selection.at(-1),
        (nodeId) => {
          setSelectedId(nodeId);
        },
      ),
    [controller],
  );

  return (
    <div className="flex h-dvh flex-col md:flex-row">
      <aside className="flex max-h-[50dvh] shrink-0 flex-col border-line bg-panel max-md:border-b md:max-h-none md:w-96 md:border-r">
        <header className="p-4 pb-2">
          <h1 className="text-base font-semibold">Knowledge Graph</h1>
        </header>
        <div role="tablist" aria-label="Paneles" className="flex gap-1 px-3">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls="panel"
              onClick={() => {
                setTab(id);
              }}
              className="cursor-pointer rounded-md px-3 py-1.5 text-sm aria-selected:bg-hover aria-selected:font-medium"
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
          {tab === 'data' && (
            <DataPanel
              empty={snapshot?.nodes.length === 0}
              onChange={refresh}
            />
          )}
          {tab === 'edit' && snapshot !== undefined && (
            <EditPanel
              snapshot={snapshot}
              selectedId={selectedId}
              onChange={refresh}
              onSelect={(nodeId) =>
                controller.dispatch({ type: 'select', nodeIds: [nodeId] })
              }
            />
          )}
          {tab === 'config' && <ConfigPanel onChange={refresh} />}
        </div>
      </aside>
      <main className="relative min-h-0 flex-1">
        <GraphCanvas controller={controller} />
        {problem !== null && (
          <div className="absolute inset-x-4 top-4">
            <Problem problem={problem} onDismiss={dismiss} />
          </div>
        )}
        {snapshot?.nodes.length === 0 && (
          <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-muted">
            El grafo está vacío. Importe documentos o cree un nodo.
          </p>
        )}
      </main>
    </div>
  );
}
