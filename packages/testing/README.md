# @caeher/knowledge-graph-testing

Comprueba que un provider propio cumple el contrato de su categoría, con el mismo kit que usan
los providers de este repositorio. Solo depende de `@caeher/knowledge-graph-contracts` y
`@caeher/knowledge-graph-graph-model`.

```ts
import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

testProvider('vector-storage', () => createMyVectorStorage());
```

Registra una prueba por regla. La fábrica se llama una vez por regla y el kit inicializa y
libera cada instancia. Si una falla, el error (`ContractViolationError`) dice cuál:

```text
[vector-storage/workspace-isolation] aisla colecciones entre espacios de trabajo: expected 0, received 1.
```

[`examples/custom-vector-storage`](../../examples/custom-vector-storage/README.md) es un
almacenamiento externo completo.

## Otros ejecutores

`testProvider` de la entrada principal usa `describe` e `it` globales (Jest, Mocha) o los que
reciba:

```ts
import { describe, it } from 'node:test';
import { testProvider } from '@caeher/knowledge-graph-testing';

testProvider('cache', createMyCache, { runner: { describe, it } });
```

`checkProvider(kind, factory, options?)` no necesita ejecutor: devuelve
`{ ok, results: [{ id, title, status, reason?, error? }] }`.

## Qué se comprueba

En todas las categorías: identidad y capacidades conocidas, ciclo de vida (incluido liberar dos
veces), señal ya abortada, señal que se aborta a mitad y operaciones simultáneas. Las
categorías síncronas (`similarity` y `entity-resolution`) no reciben señal y omiten esas tres.

Cada categoría añade sus reglas; `listContractRules(kind)` las enumera. Las de una capacidad
solo se aplican si el provider la declara, y si no, constan como omitidas en `checkProvider`.

## Opciones

| Opción          | Uso                                                                       |
| --------------- | ------------------------------------------------------------------------- |
| `name`          | Título del grupo de pruebas                                               |
| `cleanup`       | Limpieza después de cada regla                                            |
| `createContext` | Contexto propio para cada espacio de trabajo                              |
| `skip`          | `{ regla: motivo }`. Con alguna omitida no se cumple el contrato completo |

Algunas categorías admiten o exigen datos:

| Categoría      | Opciones                                                            |
| -------------- | ------------------------------------------------------------------- |
| `similarity`   | `values` (obligatoria): una consulta, algo parecido y algo distinto |
| `retrieval`    | `sources` (obligatoria): crea las fuentes vacías que llenará el kit |
| `parser`       | `input`, obligatoria en formatos binarios, y `expectedText`         |
| `code-parser`  | `file`, si no admite TypeScript                                     |
| `entity`       | `text` con alguna entidad que deba encontrar                        |
| `keyword`      | `text`                                                              |
| `relationship` | `input` con alguna relación que deba encontrar                      |
| `layout`       | `input` para adaptar la entrada, `incrementalOptions` y `maxDrift`  |
| `embedding`    | `observedKinds`: tipos de texto que recibió el motor                |
| `llm`          | `observedModels`: modelos que recibió el servidor                   |

Los providers de modelos de lenguaje se prueban contra un servidor simulado que responda
`{"answer": número}` y `{"city": texto}` a las peticiones estructuradas.

## Datos y dobles

- `createSampleGraph({ nodes, edges, seed })`, `createClusteredLayoutInput`,
  `createParsedDocument`, `createRandom(seed)` y `SAMPLE_TEXT` son reproducibles.
- `@caeher/knowledge-graph-testing/arbitraries` tiene generadores de fast-check: `graphArbitrary`,
  `vectorArbitrary`, `jsonObjectArbitrary` y `documentTextArbitrary`.
- `createMockLlmProvider({ reply, structured })` y `createMockEmbeddingProvider(dimensions)`
  funcionan sin red.
- `withFaults(provider, { latencyMs, fail })` añade esperas y errores a un provider real.
- `createTestProcessingContext` y `createTestProviderContext` crean los contextos.

Vitest y fast-check son opcionales: solo hacen falta para las entradas que los usan.
