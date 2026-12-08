# @caeher/knowledge-graph-provider-tree-sitter

Provider `code-parser` que construye un grafo de **módulos, clases, funciones** y
sus dependencias con Tree-sitter (WebAssembly). Las gramáticas se cargan bajo
demanda. Implementa {@link CodeParserProvider} de `@caeher/knowledge-graph-contracts`.

## Uso

```ts
import { createTreeSitterCodeParserProvider } from '@caeher/knowledge-graph-provider-tree-sitter';

const parser = createTreeSitterCodeParserProvider();
await parser.initialize?.();

const graph = await parser.parseRepository(
  {
    files: [
      {
        path: 'src/math.ts',
        content: 'export function add(a: number, b: number) { return a + b; }',
      },
      {
        path: 'src/index.ts',
        content: `import { add } from './math.js';\nexport function total() { return add(1, 2); }`,
      },
    ],
    tsconfig: '{ "compilerOptions": { "paths": { "@lib/*": ["src/*"] } } }',
  },
  ctx,
);
```

## Comportamiento

- Nodos: `file`, `module`, `class`, `interface`, `function`, `method`.
- Relaciones: `DEFINES`, `IMPORTS`, `EXTENDS`, `IMPLEMENTS`, `CALLS`, `DEPENDS_ON`.
- Lenguajes iniciales: TypeScript, JavaScript y Python.
- Resuelve importaciones relativas, alias de `tsconfig` y reexportaciones.
- Un archivo con errores de sintaxis sigue aportando los símbolos legibles.
- Las llamadas que no puedan resolverse con certeza quedan **sin destino**: no se
  asignan a un símbolo por coincidencia de nombre.

## Añadir un lenguaje

No hace falta modificar este paquete. Pase una {@link CodeLanguageDefinition}
con gramática WASM y consultas Tree-sitter:

```ts
createTreeSitterCodeParserProvider({
  languages: [
    {
      id: 'go',
      extensions: ['go'],
      loadGrammar: () => resolveLanguageWasm('tree-sitter-go.wasm'),
      queries: {
        symbols: '...',
        imports: '...',
        heritage: '...',
        calls: '...',
      },
    },
  ],
});
```

Capturas esperadas: `@function`, `@method`, `@class`, `@interface`, `@name`,
`@import`/`@reexport` + `@source`, `@extends`/`@implements`, `@call`.

## Entorno

Node.js (`execution: 'local'`). Tree-sitter corre en WebAssembly.
