# @caeher/knowledge-graph-plugin-system

Amplía un grafo con paquetes externos, sin modificar el núcleo.

```ts
import { createKnowledgeGraph } from '@caeher/knowledge-graph';
import {
  definePlugin,
  loadPlugins,
} from '@caeher/knowledge-graph-plugin-system';

const people = definePlugin({
  name: 'people',
  version: '1.0.0',
  core: '^0.0.0',
  nodeTypes: [{ type: 'employee' }],
  query: {
    employees: (query) => query.nodes({ type: 'employee' }),
  },
});

await using graph = createKnowledgeGraph();
await using plugins = await loadPlugins(graph, [people]);
await plugins.query().employees().limit(10).execute();
```

## Puntos de extensión

| Campo                    | Qué añade                                                               | Cómo se usa                      |
| ------------------------ | ----------------------------------------------------------------------- | -------------------------------- |
| `providers`              | Cualquier provider, como en `graph.providers`                           | Igual que los demás              |
| `nodeTypes`, `edgeTypes` | Tipos con su validación                                                 | Al escribir a mano               |
| `validators`             | Reglas sobre todo lo que se escribe: a mano, con `build()` o `import()` | Lanzan un error para rechazarlo  |
| `stages`                 | Etapas de `build()`; si devuelven `nodes` o `mentions`, se guardan      | `graph.build()`                  |
| `listeners`              | Reacciones a eventos del grafo                                          | Automático                       |
| `algorithms`             | Cálculos sobre el grafo o sobre el resultado de una consulta            | `plugins.run(nombre, opciones)`  |
| `query`                  | Métodos de la API fluida, con sus tipos                                 | `plugins.query()`                |
| `serializers`            | Formatos de exportación e importación                                   | `plugins.export()` y `.import()` |
| `setup`                  | Código propio al terminar la carga; puede devolver su limpieza          | Automático                       |

[`examples/plugin-glossary`](../../examples/plugin-glossary) los usa todos.

## Garantías

- **Versiones.** `core` y `dependencies` son rangos semánticos. Se comprueban, junto con los
  ciclos y las ausencias, antes de registrar nada.
- **Todo o nada.** Si falla un plugin, `load()` retira también los demás de la misma llamada.
- **Conflictos.** Dos plugins no pueden registrar el mismo nombre ni sustituir algo del grafo.
  El error indica cuál lo registró antes.
- **Retirada.** `unload()` elimina lo registrado y libera sus providers. Falla si otro plugin
  cargado lo necesita. Los datos ya guardados se conservan; lo que extrajo una etapa desaparece
  en el siguiente `build()`.

Un plugin es código con los mismos permisos que la aplicación: no se ejecuta aislado.

Los métodos de consulta están en `plugins.query()`, no en `graph.query()`. Para otro espacio de
trabajo o una transacción, pase ese grafo: `plugins.query(graph.workspace('equipo'))`. `dispose()`
retira los plugins, pero no cierra el grafo.
