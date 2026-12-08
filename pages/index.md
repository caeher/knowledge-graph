---
layout: default
---

Construye grafos de conocimiento desde documentos o datos propios. Combina
proveedores de extracción, almacenamiento, consultas y visualización con una API
modular para TypeScript y JavaScript.

## Instalación

Requiere Node.js 22 o superior. Instala el núcleo y el almacenamiento en memoria:

```sh
pnpm add @caeher/knowledge-graph @caeher/knowledge-graph-storage-memory
```

El paquete principal se publica como `@caeher/knowledge-graph` y los módulos como
`@caeher/knowledge-graph-<módulo>`, bajo el scope `@caeher`.
Consulta las versiones disponibles en
[npm](https://www.npmjs.com/package/@caeher/knowledge-graph).

## Guías y ejemplos

- [Introducción y API](https://github.com/caeher/knowledge-graph#readme)
- [Grafo creado a mano](https://github.com/caeher/knowledge-graph/tree/main/examples/manual-graph)
- [Documentos y notas de Obsidian](https://github.com/caeher/knowledge-graph/tree/main/examples/obsidian-notes)
- [Análisis de código con Tree-sitter](https://github.com/caeher/knowledge-graph/tree/main/examples/code-analysis)
- [GraphRAG](https://github.com/caeher/knowledge-graph/tree/main/examples/graphrag)
- [Integración en el navegador](https://github.com/caeher/knowledge-graph/tree/main/examples/vanilla)
- [Todos los ejemplos](https://github.com/caeher/knowledge-graph/tree/main/examples)
- [Decisiones de arquitectura](https://github.com/caeher/knowledge-graph/tree/main/docs/adr)

## Desarrollo

```sh
git clone https://github.com/caeher/knowledge-graph.git
cd knowledge-graph
pnpm install --frozen-lockfile
pnpm check
```

Para ejecutar el playground con sus funciones de servidor:

```sh
pnpm build
pnpm --filter @caeher/knowledge-graph-playground dev
```

[Código fuente](https://github.com/caeher/knowledge-graph) ·
[Reportar un problema](https://github.com/caeher/knowledge-graph/issues)
