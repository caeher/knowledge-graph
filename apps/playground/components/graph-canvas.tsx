'use client';

import { connectController } from '@caeher/knowledge-graph-adapter-core';
import type { InteractionController } from '@caeher/knowledge-graph-interaction-controller';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { toProblem } from '@/lib/api';
import type { ApiProblem } from '@/lib/api-types';
import { createRenderer, type MountedRenderer } from '@/lib/create-renderer';
import { isArrow, nextNode } from '@/lib/keyboard';
import {
  createPlaygroundView,
  RENDERERS,
  type ViewSettings,
} from '@/lib/view-settings';

import { Problem } from './ui';

export function GraphCanvas({
  controller,
  settings,
  onOpenDetails,
}: {
  controller: InteractionController;
  settings: ViewSettings;
  onOpenDetails: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState<MountedRenderer>();
  const [problem, setProblem] = useState<ApiProblem>();
  const { renderer, theme } = settings;

  // El tema también recrea el renderer: algunos fijan el color del texto al crearse.
  useEffect(() => {
    const host = document.createElement('div');
    host.className = 'size-full';
    container.current!.append(host);
    let current: MountedRenderer | undefined;
    let cancelled = false;
    setProblem(undefined);
    createRenderer(renderer, host).then(
      (created) => {
        if (cancelled) {
          created.dispose();
        } else {
          current = created;
          setMounted(created);
        }
      },
      (error: unknown) => {
        if (!cancelled) {
          setProblem({
            ...toProblem(error),
            title: `No se pudo iniciar ${RENDERERS[renderer]}`,
            hint: 'Elija otro renderer en «Explorar». Sigma y Three.js necesitan WebGL.',
          });
        }
      },
    );
    return () => {
      cancelled = true;
      setMounted(undefined);
      current?.dispose();
      host.remove();
    };
  }, [renderer, theme]);

  // La selección, los filtros y las posiciones viven en el controlador.
  useEffect(
    () =>
      mounted === undefined || mounted.adapter.disposed
        ? undefined
        : connectController(mounted.adapter, controller, {
            createView: (projection) =>
              createPlaygroundView(projection, settings),
          }),
    [mounted, controller, settings],
  );

  const onKeyDown = (event: KeyboardEvent): void => {
    const { selection, positions } = controller.getSnapshot();
    if (event.key === 'Escape') {
      controller.dispatch({ type: 'clear-selection' });
    } else if (event.key === 'Enter' && selection.length > 0) {
      event.preventDefault();
      onOpenDetails();
    } else if (isArrow(event.key)) {
      event.preventDefault();
      const next = nextNode(
        event.key,
        controller.project().snapshot,
        positions,
        selection.at(-1),
      );
      if (next !== undefined) {
        controller.dispatch({ type: 'select', nodeIds: [next] });
      }
    }
  };

  return (
    <>
      <div
        ref={container}
        role="application"
        tabIndex={0}
        aria-label="Grafo de conocimiento. Use las flechas para recorrer los nodos, Intro para abrir el detalle y Escape para quitar la selección."
        data-renderer={mounted?.adapter.name}
        onKeyDown={onKeyDown}
        className="absolute inset-0 overflow-hidden text-ink -outline-offset-2"
      />
      {problem !== undefined && (
        <div className="absolute inset-x-4 top-4">
          <Problem problem={problem} />
        </div>
      )}
    </>
  );
}
