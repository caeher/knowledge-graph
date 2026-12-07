# @knowledge-graph/pipeline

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
import { createEventBus } from '@knowledge-graph/event-system';
import {
  asAnyStageDefinition,
  defineStage,
  runPipeline,
} from '@knowledge-graph/pipeline';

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
