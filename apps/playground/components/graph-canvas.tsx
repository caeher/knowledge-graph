'use client';

import { connectController } from '@knowledge-graph/adapter-core';
import { createCytoscapeAdapter } from '@knowledge-graph/adapter-cytoscape';
import type { InteractionController } from '@knowledge-graph/interaction-controller';
import { useEffect, useRef } from 'react';

export function GraphCanvas({
  controller,
}: {
  controller: InteractionController;
}) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const adapter = createCytoscapeAdapter({ container: container.current! });
    const disconnect = connectController(adapter, controller, {
      style: { sizeMetric: 'pagerank' },
    });
    return () => {
      disconnect();
      adapter.dispose();
    };
  }, [controller]);
  return (
    <div
      role="img"
      aria-label="Grafo de conocimiento"
      className="absolute inset-0"
    >
      <div ref={container} className="size-full" />
    </div>
  );
}
