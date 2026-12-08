# @caeher/knowledge-graph-pipeline

Motor de etapas de procesamiento con dependencias, paralelismo configurable,
fallos parciales y mutaciones sobre pipelines existentes.

## Responsabilidades

- Declarar etapas con `defineStage()` (entradas/salidas tipadas, dependencias,
  versión, ámbito y providers requeridos).
- Validar el grafo antes de ejecutar (ciclos, dependencias ausentes y providers).
- Ejecutar etapas independientes en paralelo con límite de concurrencia.
- Insertar, reemplazar, omitir y reordenar etapas.
- Aplicar políticas de error por etapa: detener, omitir el documento o degradar.
- Emitir `pipeline:started`, `pipeline:completed` y `pipeline:failed` en el bus
  de eventos inyectado.
- Reutilizar resultados de etapas **almacenables** mediante un `CacheProvider`
  opcional: clave con hash de entrada, versión de etapa, providers, versión del
  provider y `cacheConfig`; etiquetas por documento para invalidación; informe con
  `computed` y `reused`; `forceExecution` para forzar recomputo total o desde una
  etapa y sus dependientes.

Las etapas con `storable: false` siempre se ejecutan y no usan la caché de etapa.

## Uso básico

```ts
import { createEventBus } from '@caeher/knowledge-graph-event-system';
import {
  asAnyStageDefinition,
  defineStage,
  runPipeline,
} from '@caeher/knowledge-graph-pipeline';

const parse = defineStage({
  id: 'parse',
  version: '1',
  scope: 'document',
  run: async () => ({ text: 'hola' }),
});

const extract = defineStage({
  id: 'extract',
  version: '1',
  scope: 'document',
  dependsOn: ['parse'],
  onError: 'skip-document',
  run: async (_ctx, input) => input.parse,
});

const report = await runPipeline({
  pipelineId: 'ingest',
  stages: [asAnyStageDefinition(parse), asAnyStageDefinition(extract)],
  documents: [{ id: 'doc-1' }],
  providers: resolver,
  events: createEventBus(),
  workspace: { root: '/tmp/kg' },
});
```

## Orden de referencia de etapas

Ingesta → parsing → normalización → chunking → keywords → entidades →
embeddings → resolución de entidades → relaciones → construcción del grafo →
comunidades → análisis → persistencia.

Este paquete no implementa esas etapas concretas; solo el motor que las orquestará.

## Procesamiento continuo

`runPipeline` conserva las salidas de todos sus documentos hasta terminar. Para un corpus que no
cabe en memoria, `batchStream` lo divide y `mapStream` encadena etapas con una cola acotada entre
cada dos. Nada se lee hasta que hay hueco: un consumidor lento frena la lectura.

```ts
const batches = batchStream(readDocuments(), 16);
const extracted = mapStream(batches, extract, { concurrency: 4, capacity: 4 });
for await (const result of extracted) {
  await save(result); // mientras tanto hay, como mucho, 4 lotes esperando
}
```

Los resultados salen en el orden de la fuente. Si algo falla o el consumidor se detiene, aborta
la señal que recibe cada función y espera a lo que estaba en curso. Una fuente que no atienda su
propia cancelación retrasa ese cierre. Para construir un grafo así, usa `graph.buildStream()` de
`@caeher/knowledge-graph-core`.
