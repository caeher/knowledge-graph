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

## Dependencias

Solo `@knowledge-graph/contracts`. No importa providers, storage ni adapters (ADR 0001).
Superficie isomórfica salvo configuraciones que referencien APIs solo servidor en el futuro
(ADR 0005).
