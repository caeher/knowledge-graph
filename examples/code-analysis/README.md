# Análisis de código

Extrae con Tree-sitter los módulos, funciones y llamadas de un proyecto
([`project`](./project)), los guarda en un grafo y busca qué afecta a una función y qué archivos
son más centrales.

```sh
pnpm turbo run build --filter=@caeher/knowledge-graph-example-code-analysis
pnpm --filter @caeher/knowledge-graph-example-code-analysis start
```
