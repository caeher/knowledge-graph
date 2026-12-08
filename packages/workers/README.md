# @caeher/knowledge-graph-workers

Ejecuta análisis, comunidades y layouts fuera del hilo principal, con Worker Threads en Node.js
y Web Workers en el navegador. El provider conserva su contrato y sus resultados.

El módulo del worker declara qué providers atiende:

```ts
// graph.worker.ts
import { serveProviders } from '@caeher/knowledge-graph-workers/worker';

serveProviders([createAnalyticsProvider(), createForceAtlas2Layout()]);
```

La aplicación crea el grupo y envuelve los mismos providers, con las mismas opciones:

```ts
import { createWorkerPool, runInWorker } from '@caeher/knowledge-graph-workers';

const pool = createWorkerPool({
  createWorker: () =>
    new Worker(new URL('./graph.worker.ts', import.meta.url), {
      type: 'module',
    }),
});
const analytics = runInWorker(createAnalyticsProvider(), { pool });
const layout = runInWorker(createForceAtlas2Layout(), { pool });

const graph = createKnowledgeGraph({ providers: { analytics } });
```

En Node.js, `Worker` es el de `node:worker_threads`. `new Worker(new URL(…))` se escribe en la
aplicación porque así lo reconocen Vite, webpack y Turbopack.

## Posiciones intermedias

`startLayoutSimulation(layout, input, ctx, { onProgress })` recibe las de cada paso, y permite
pausar y cancelar. El grafo solo viaja en el primero.

## Grupo

- `size` limita los workers (por defecto, los núcleos menos uno, hasta 4) y `maxQueueSize`, las
  tareas en espera (1000). Arrancan con la primera tarea y no mantienen vivo el proceso.
- Cancelar la señal termina el worker que calcula, porque un cálculo síncrono no atiende
  mensajes. El siguiente trabajo arranca otro.
- Si un worker se cae, su tarea se repite una vez. Si vuelve a caerse, falla con
  `KnowledgeGraphProviderError`.
- Si los workers no se pueden crear, no cargan o no responden en `startupTimeoutMs` (10 s), se
  calcula en el hilo principal y se avisa una vez por provider con `logger.warn`.
  `pool.stats.available` lo indica.
- `await pool.dispose()` los termina y cancela lo pendiente.

## Qué cruza de un hilo a otro

El grafo viaja en arrays tipados que se transfieren sin copia: ids, extremos, tipos, pesos,
sentido, tamaños y comunidades. Las posiciones vuelven igual. Otros campos de los nodos no se
envían. Las opciones se copian, así que no pueden contener funciones.

Los mensajes del registro y los errores llegan al hilo principal con su clase. Los eventos que
publique el provider (`events`) se quedan en el worker.
