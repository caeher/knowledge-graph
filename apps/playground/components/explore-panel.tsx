'use client';

import type { GraphSnapshot } from '@caeher/knowledge-graph-graph-model';
import type { InteractionController } from '@caeher/knowledge-graph-interaction-controller';
import { useState } from 'react';

import { getJson } from '@/lib/api';
import type { SearchResponse } from '@/lib/api-types';
import {
  EXPLICIT_ORIGINS,
  INFERRED_ORIGINS,
  LAYOUTS,
  RENDERERS,
  type ViewSettings,
} from '@/lib/view-settings';

import { Button, Field, FIELD, Problem, Section } from './ui';
import { useAction } from './use-action';
import { useInteraction } from './use-interaction';

const TYPE_LABELS: Record<string, string> = {
  concept: 'Conceptos',
  document: 'Documentos',
  section: 'Secciones',
  chunk: 'Fragmentos',
};

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
      />
      {label}
    </label>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Readonly<Record<T, string>>;
  onChange: (value: T) => void;
}) {
  return (
    <Field label={label}>
      <select
        value={value}
        className={FIELD}
        onChange={(event) => {
          onChange(event.target.value as T);
        }}
      >
        {Object.entries<string>(options).map(([id, text]) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );
}

function Search({
  controller,
  snapshot,
}: {
  controller: InteractionController;
  snapshot: GraphSnapshot;
}) {
  const { busy, problem, run, dismiss } = useAction();
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'text' | 'semantic'>('text');
  const [results, setResults] = useState<SearchResponse['results']>();

  const clear = (): void => {
    setQuery('');
    setResults(undefined);
    controller.dispatch({ type: 'set-search-results', nodeIds: [] });
  };
  const search = () =>
    run(async () => {
      const needle = normalize(query);
      const found =
        mode === 'semantic'
          ? (
              await getJson<SearchResponse>(
                `/api/search?q=${encodeURIComponent(query)}`,
              )
            ).results
          : snapshot.nodes
              .filter(
                ({ type, label, aliases, content }) =>
                  type !== 'chunk' &&
                  [label, ...aliases, content ?? ''].some((text) =>
                    normalize(text).includes(needle),
                  ),
              )
              // Primero los que se llaman así.
              .sort(
                (a, b) =>
                  Number(normalize(b.label).includes(needle)) -
                  Number(normalize(a.label).includes(needle)),
              )
              .map(({ id, label, type }) => ({
                nodeId: id,
                label,
                excerpt: TYPE_LABELS[type] ?? type,
              }));
      setResults(found);
      controller.dispatch({
        type: 'set-search-results',
        nodeIds: found.map(({ nodeId }) => nodeId),
      });
    });

  return (
    <Section title="Buscar">
      <form
        role="search"
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void search();
        }}
      >
        <input
          type="search"
          required
          aria-label="Buscar en el grafo"
          placeholder="Máquina, compilador…"
          value={query}
          className={FIELD}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {(
            [
              ['text', 'Por texto'],
              ['semantic', 'Por significado'],
            ] as const
          ).map(([id, label]) => (
            <label key={id} className="flex items-center gap-1.5">
              <input
                type="radio"
                name="search-mode"
                checked={mode === id}
                onChange={() => {
                  setMode(id);
                }}
              />
              {label}
            </label>
          ))}
          <span className="ml-auto flex gap-2">
            {results !== undefined && <Button onClick={clear}>Limpiar</Button>}
            <Button primary type="submit" disabled={busy}>
              Buscar
            </Button>
          </span>
        </div>
      </form>
      {problem !== null && <Problem problem={problem} onDismiss={dismiss} />}
      <div aria-live="polite" className="text-sm">
        {results !== undefined && (
          <p className="text-muted">
            {results.length === 0
              ? 'Sin resultados. La búsqueda por significado solo cubre documentos procesados.'
              : `Resultados: ${String(results.length)}`}
          </p>
        )}
      </div>
      {results !== undefined && results.length > 0 && (
        <ul
          aria-label="Resultados"
          className="max-h-60 space-y-1 overflow-y-auto"
        >
          {results.map(({ nodeId, label, excerpt }) => (
            <li key={nodeId}>
              <button
                type="button"
                className="w-full cursor-pointer rounded-md px-2 py-1 text-left text-sm hover:bg-hover"
                onClick={() =>
                  controller.dispatch({ type: 'select', nodeIds: [nodeId] })
                }
              >
                <span className="block font-medium">{label}</span>
                <span className="line-clamp-2 text-xs text-muted">
                  {excerpt}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

const normalize = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function ExplorePanel({
  controller,
  snapshot,
  settings,
  hiddenTypes,
  onSettings,
  onHiddenTypes,
  onReset,
}: {
  controller: InteractionController;
  snapshot: GraphSnapshot;
  settings: ViewSettings;
  hiddenTypes: ReadonlySet<string>;
  onSettings: (change: Partial<ViewSettings>) => void;
  onHiddenTypes: (types: ReadonlySet<string>) => void;
  onReset: () => void;
}) {
  const filters = useInteraction(controller, (state) => state.filters);
  const showBridges = useInteraction(
    controller,
    (state) => state.showInterCommunityEdges,
  );
  const showIsolated = useInteraction(
    controller,
    (state) => state.showIsolatedNodes,
  );
  const types = [...new Set(snapshot.nodes.map(({ type }) => type))].sort();
  const certainty =
    filters.origins.length === 0
      ? 'all'
      : filters.origins.includes('explicit')
        ? 'explicit'
        : 'inferred';

  return (
    <>
      <Search controller={controller} snapshot={snapshot} />
      <Section title="Filtrar">
        <Choice
          label="Comunidad"
          value={filters.communityIds[0] ?? ''}
          options={{
            '': 'Todas',
            ...Object.fromEntries(
              snapshot.communities.map(
                ({ id, label, memberNodeIds }, index) => [
                  id,
                  `${label ?? `Comunidad ${String(index + 1)}`} (${String(memberNodeIds.length)})`,
                ],
              ),
            ),
          }}
          onChange={(communityId: string) =>
            controller.dispatch({
              type: 'set-filters',
              filters: {
                communityIds: communityId === '' ? [] : [communityId],
              },
            })
          }
        />
        <Choice
          label="Relaciones"
          value={certainty}
          options={{
            all: 'Explícitas e inferidas',
            explicit: 'Solo explícitas',
            inferred: 'Solo inferidas',
          }}
          onChange={(value) =>
            controller.dispatch({
              type: 'set-filters',
              filters: {
                origins:
                  value === 'all'
                    ? []
                    : value === 'explicit'
                      ? EXPLICIT_ORIGINS
                      : INFERRED_ORIGINS,
              },
            })
          }
        />
        <Check
          label="Conexiones entre comunidades"
          checked={showBridges}
          onChange={(show) =>
            controller.dispatch({
              type: 'set-show-inter-community-edges',
              show,
            })
          }
        />
        <Check
          label="Nodos sin relaciones"
          checked={showIsolated}
          onChange={(show) =>
            controller.dispatch({ type: 'set-show-isolated-nodes', show })
          }
        />
        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-sm font-medium">Tipos de nodo</legend>
          {types.map((type) => (
            <Check
              key={type}
              label={TYPE_LABELS[type] ?? type}
              checked={!hiddenTypes.has(type)}
              onChange={(visible) => {
                const next = new Set(hiddenTypes);
                if (visible) {
                  next.delete(type);
                } else {
                  next.add(type);
                }
                // Sin ningún tipo no quedaría nada que mostrar.
                if (types.some((candidate) => !next.has(candidate))) {
                  onHiddenTypes(next);
                }
              }}
            />
          ))}
        </fieldset>
      </Section>
      <Section title="Aspecto">
        <Choice
          label="Renderer"
          value={settings.renderer}
          options={RENDERERS}
          onChange={(renderer) => {
            onSettings({ renderer });
          }}
        />
        <Choice
          label="Disposición"
          value={settings.layout}
          options={LAYOUTS}
          onChange={(layout) => {
            onSettings({ layout });
          }}
        />
        <Field label="Separación entre nodos">
          <input
            type="range"
            min={30}
            max={150}
            step={10}
            value={settings.spacing}
            className="w-full accent-accent"
            onChange={(event) => {
              onSettings({ spacing: event.target.valueAsNumber });
            }}
          />
        </Field>
        <Field label="Tamaño de los nodos">
          <input
            type="range"
            min={6}
            max={30}
            value={settings.nodeSize}
            className="w-full accent-accent"
            onChange={(event) => {
              onSettings({ nodeSize: event.target.valueAsNumber });
            }}
          />
        </Field>
        <Choice
          label="Color según"
          value={settings.colorBy}
          options={{ community: 'Comunidad', type: 'Tipo de nodo' }}
          onChange={(colorBy) => {
            onSettings({ colorBy });
          }}
        />
        <Choice
          label="Tema"
          value={settings.theme}
          options={{ light: 'Claro', dark: 'Oscuro' }}
          onChange={(theme) => {
            onSettings({ theme });
          }}
        />
        <Check
          label="Nombres de los nodos"
          checked={settings.showNodeLabels}
          onChange={(showNodeLabels) => {
            onSettings({ showNodeLabels });
          }}
        />
        <Check
          label="Tipos de las relaciones"
          checked={settings.showEdgeLabels}
          onChange={(showEdgeLabels) => {
            onSettings({ showEdgeLabels });
          }}
        />
        <Button onClick={onReset}>Restablecer</Button>
      </Section>
    </>
  );
}
