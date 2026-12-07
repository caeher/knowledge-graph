# @knowledge-graph/core

Composición del núcleo público: logging estructurado, propagación de `executionId` y
trazas opcionales compatibles con OpenTelemetry sin dependencias externas.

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
} from '@knowledge-graph/core';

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
import { createEventBus } from '@knowledge-graph/event-system';
import { createProviderRegistry } from '@knowledge-graph/core';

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

## Dependencias

`@knowledge-graph/contracts` y `@knowledge-graph/event-system`. No importa providers,
storage ni adapters (ADR 0001).
Superficie isomórfica salvo configuraciones que referencien APIs solo servidor en el futuro
(ADR 0005).
