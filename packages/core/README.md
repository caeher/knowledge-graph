# @caeher/knowledge-graph

Composición del núcleo público: punto de entrada `createKnowledgeGraph`, logging
estructurado, propagación de `executionId` y trazas opcionales compatibles con
OpenTelemetry sin dependencias externas.

## createKnowledgeGraph

`createKnowledgeGraph()` compone el registro de providers, el bus de eventos y el ciclo de
vida (`initialize`, `healthCheck`, `dispose`, `await using`). Sin argumentos registra
providers en memoria integrados (`graph-storage`, `vector-storage`, `cache`) respetando
ADR 0001 (sin importar `storage-*`).

```ts
import { createKnowledgeGraph } from '@caeher/knowledge-graph';

const graph = createKnowledgeGraph({
  providers: {
    storage: myGraphStorage,
    vectors: myVectorStorage,
  },
});

await graph.initialize();
const storage = graph.requireProvider('graph-storage');
const tenant = graph.workspace('tenant-a');
```

`graph.workspace` expone `root` y actúa como función (`graph.workspace('child')`) para vistas
aisladas sobre el mismo almacenamiento.

### Ingesta de documentos

`graph.ingest()` acepta un documento, una lista, un iterador asíncrono o `{ source: '<nombre>' }`
para resolver un provider `source` del registro. Registra metadatos (`documentId`, origen, huella,
estado) en `graph-storage` y emite `document:added` / `document:updated`.

```ts
await graph.ingest({
  content: '# Nota',
  origin: { uri: 'inline://note', relativePath: 'notes/nota.md' },
});

const report = await graph.ingest({ source: 'filesystem' });
```

Los archivos que superan `graph.limits.maxDocumentBytes` se omiten y figuran en el informe como
`skipped` sin leer el contenido cuando el listado ya conoce el tamaño.

### Sincronización incremental

`graph.sync(source)` compara primero la huella del listado (checksum, mtime y tamaño) y, si
cambia, el hash de contenido. Clasifica cada documento como `added`, `updated`, `moved`,
`unchanged` o `removed`, emite `document:added` / `document:updated` / `document:removed` y
deja el pipeline y los embeddings para que `graph.build()` reprocese solo los fragmentos
afectados. Un listado incompleto no se interpreta como bajas. `dryRun: true` clasifica sin
escribir.

```ts
const preview = await graph.sync('filesystem', { dryRun: true });
const applied = await graph.sync({ source: 'filesystem' });
```

`graph.build()` retira la evidencia extraída de documentos actualizados o dados de baja,
recalcula peso y confianza, borra relaciones vacías y aplica `pipeline.orphanNodes`
(`delete` por defecto, o `keep` / `mark`). Conserva nodos y relaciones con procedencia
`manual`.

## Construcción manual

`graph.nodes` y `graph.edges` exponen `add`, `addMany`, `upsert`, `get`, `update`, `remove` y
`has`. Las operaciones validan tipos con el registro (`options.types` o modo abierto por defecto),
comprueban extremos en relaciones y añaden procedencia `manual`. Al borrar un nodo se eliminan en
cascada las relaciones incidentes y los vectores asociados (colección `nodes` y las de
`pipeline.vectorCollections`). Los eventos `node:*` y `relationship:*` se emiten al confirmar cada
operación; con `graph.transaction()` se agrupan hasta el `commit` del almacenamiento cuando declara
la capacidad `transactions`.

```ts
await graph.nodes.add({ id: 'laravel', label: 'Laravel', type: 'technology' });
await graph.edges.add({ source: 'laravel', target: 'php', type: 'WRITTEN_IN' });
```

`requireProvider(kind)` falla con la categoría faltante si no hay registro.

## Logging

- `createNoopLogger()` no emite registros (`silent` por defecto).
- `createStructuredLogger({ sink, level })` serializa campos con
  `serializeForLog` de `contracts` (secretos y contenido documental redactados salvo opt-in).
- `createLogSinkFromBindingsLogger(pinoLike)` adapta loggers estilo pino en pocas líneas.

```ts
import {
  createExecutionTrace,
  createLogSinkFromBindingsLogger,
  createStructuredLogger,
} from '@caeher/knowledge-graph';

const logger = createStructuredLogger({
  level: 'info',
  sink: createLogSinkFromBindingsLogger(pino),
});

const trace = createExecutionTrace({ logger, executionId: 'exec-1' });
trace
  .pipelineScope('ingest')
  .stageScope('parse')
  .providerScope('demo')
  .providerLogger.info('done');
```

## Trazas

`createNoopTracer()` implementa el contrato `Tracer` de `contracts` sin coste cuando no hay
backend de observabilidad.

## Provider registry

`createProviderRegistry({ logger, events })` registra instancias o factorías perezosas por
categoría y nombre, resuelve el predeterminado con `get(kind)` / `resolve(kind)` y emite
`provider:registered`, `provider:initialized` y `provider:error` en el bus de eventos.

```ts
import { createEventBus } from '@caeher/knowledge-graph-event-system';
import { createProviderRegistry } from '@caeher/knowledge-graph';

const events = createEventBus();
const registry = createProviderRegistry({ events });
registry.register({ kind: 'llm', name: 'demo', provider: myLlm });
registry.setDefault('llm', 'demo');
await registry.initialize();
const llm = registry.get('llm');
```

`setFallbackChain` y `runWithFallback` avanzan solo ante errores `retryable`. Para
`embedding`, la cadena se valida contra `embeddingVectorSpace` compatible.
`runComposed` ejecuta varios providers de una categoría y fusiona resultados.

## Ejecutor de providers

`createProviderExecutor` aplica timeout, cancelación (`AbortSignal`), reintentos con espera
exponencial y variación solo ante errores `retryable` (respetando `Retry-After` en el
contexto), límites de concurrencia y tasa por provider, y división en lotes según
`maxBatchSize` conservando el orden. Las excepciones se normalizan a errores de `contracts`.

```ts
import { createProviderExecutor } from '@caeher/knowledge-graph';

const executor = createProviderExecutor({
  defaultTimeoutMs: 30_000,
  defaultLimits: { maxConcurrent: 4, requestsPerMinute: 120 },
});

const value = await executor.execute(
  provider,
  (signal) => providerClient.call(signal),
  {
    signal: abortController.signal,
  },
);

const batch = await executor.executeBatch(provider, items, (chunk, signal) =>
  providerClient.embedMany(chunk, signal),
);
```

## Dependencias

`@caeher/knowledge-graph-contracts` y `@caeher/knowledge-graph-event-system`. No importa providers,
storage ni adapters (ADR 0001).
Superficie isomórfica salvo configuraciones que referencien APIs solo servidor en el futuro
(ADR 0005).

### Consistencia entre grafo y vectores

El grafo y los vectores pueden vivir en motores distintos, sin una transacción común. Antes de
cambiar el grafo, el núcleo anota en sus metadatos los ids cuyos vectores debe revisar y los
retira cuando el almacenamiento vectorial confirma. Si este falla, el grafo queda guardado y
cada `build()` o `sync()` posterior reintenta lo anotado.

```ts
const report = await graph.verify(); // vectores ausentes, desfasados y sobrantes
if (!report.ok) {
  await graph.repair(); // a partir de los chunks guardados, sin releer documentos
}
```

`verify()` compara el índice completo. `repair()` usa el modelo de embeddings solo para lo que
no esté en la caché; si el índice activo se creó con otro modelo, hay que usar
`graph.vectors.reindex()`. La anotación se protege de escrituras simultáneas dentro de un
proceso; si varios procesos escriben a la vez en el mismo espacio de trabajo, conviene ejecutar
`verify()` de forma periódica.

### Cambiar de almacenamiento

`copyGraph()` y `copyVectors()` trasladan un espacio de trabajo por lotes, sin recalcular
embeddings. Los providers deben estar inicializados y el origen, sin escrituras.

```ts
import { copyGraph, copyVectors } from '@caeher/knowledge-graph';

await copyGraph({ source: sqlite, target: postgres, workspace: 'default' });
await copyVectors({
  source: qdrant,
  target: pgvector,
  workspace: 'default',
  resumeFrom: await readCheckpoint(), // `undefined` la primera vez
  onCheckpoint: (checkpoint) => saveCheckpoint(checkpoint),
});
```

Las capacidades de cada motor están en
[`docs/storage-capabilities.md`](../../docs/storage-capabilities.md).

## Grafos y corpus grandes

`graph.build()` extrae todos los documentos antes de escribir. `graph.buildStream()` trabaja por
lotes y solo lee cuando hay hueco: como mucho hay `batchSize × concurrency` documentos en memoria,
y un almacenamiento lento frena la lectura de la fuente.

```ts
const report = await graph.buildStream({
  input: { source: 'filesystem' }, // o un iterador; sin `input`, lo ya incorporado
  batchSize: 16,
  concurrency: 2,
  onBatch: ({ documentIds }) => console.log(documentIds.length),
});
```

Cada lote terminado queda anotado en los metadatos de sus documentos. Tras un corte, la misma
llamada omite los que ya se construyeron con el mismo contenido y configuración. La
configuración incluye el nombre y la versión de los providers, pero no sus opciones: si las
cambias, usa otra `revision`.

- Con los mismos documentos, el grafo es igual al de `build()` salvo en lo que compara documentos
  entre sí: providers de relaciones de alcance `corpus`, etapas globales de extensiones, poda y
  umbrales `minWeight`. Si hay alguno, `buildStream()` falla; con `crossDocument: 'batch'` los
  aplica dentro de cada lote.
- Un documento nuevo solo lee los nodos y relaciones que aporta. Uno que cambia obliga a recorrer
  el grafo por páginas para retirar su evidencia anterior: la memoria no crece, pero sí el tiempo.
- No detecta bajas ni movimientos; para eso, `graph.sync()` y después `buildStream()` sin `input`.

`graph.partitions()` recorre el grafo por partes de hasta `maxNodes` nodos:

```ts
for await (const part of graph.partitions({ by: 'component' })) {
  await analytics.run({ ...part, metrics: [{ algorithm: 'degree' }] }, ctx);
}
```

### Operaciones que necesitan el grafo completo

Fallan con un error, en lugar de agotar la memoria, si el grafo supera `limits.maxGraphElements`
nodos más aristas (un millón por defecto).

| Operación                                   | Qué carga                          | Alternativa parcial                                |
| ------------------------------------------- | ---------------------------------- | -------------------------------------------------- |
| `snapshot()`, `export()`                    | Nodos, aristas y comunidades       | `query`, `partitions()` o `copyGraph()`            |
| `import()`                                  | El archivo y el resultado          | `copyGraph()`                                      |
| `analyze()`                                 | Nodos y aristas                    | El provider `analytics` sobre cada partición       |
| `detectCommunities()`                       | Nodos y aristas                    | El provider `community` sobre cada componente      |
| `query()` sin ids, tipo ni filtro           | Los nodos seleccionados            | `nodes({ ids })`, tipos y filtros                  |
| `query().search()`                          | Todos los nodos, para el índice    | `searchText()` del almacenamiento, si lo admite    |
| `query()` con métricas sin guardar          | Nodos y aristas                    | Guardarlas antes con `analyze()`                   |
| `build()`                                   | Todos los documentos y lo extraído | `buildStream()` (sin límite explícito)             |
| `sync()`, `partitions({ by: 'component' })` | Fichas de documentos; ids de nodos | Crecen con el grafo, pero sin textos ni relaciones |

Una métrica por componente no siempre equivale a la global: el grado sí; PageRank reparte la
puntuación dentro de cada parte. `complete: false` indica que una parte no contiene todo su grupo.
