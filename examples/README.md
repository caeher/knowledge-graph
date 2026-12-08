# Ejemplos

Cada carpeta es un proyecto independiente que solo usa la API pública. Sus pruebas se ejecutan en
CI.

| Ejemplo                                            | Qué muestra                                                       |
| -------------------------------------------------- | ----------------------------------------------------------------- |
| [`manual-graph`](./manual-graph)                   | Grafo hecho a mano, consultas, exportación e importación          |
| [`obsidian-notes`](./obsidian-notes)               | Carpeta de notas enlazadas y retroenlaces                         |
| [`code-analysis`](./code-analysis)                 | Módulos y llamadas de un proyecto, impacto y centralidad          |
| [`graphrag`](./graphrag)                           | Contexto citable para responder preguntas                         |
| [`incremental-sync`](./incremental-sync)           | Sincronización incremental con SQLite                             |
| [`vector-databases`](./vector-databases)           | El mismo programa con memoria, pgvector, Qdrant y Chroma          |
| [`custom-vector-storage`](./custom-vector-storage) | Provider propio comprobado con el kit de pruebas                  |
| [`plugin-glossary`](./plugin-glossary)             | Plugin con tipos, etapa, consulta, algoritmo y serializador       |
| [`vanilla`](./vanilla)                             | Explorador en el navegador sin framework y con un renderer propio |

La aplicación completa está en [`apps/playground`](../apps/playground/README.md).
