# Plugin de ejemplo: glosario

Extrae definiciones escritas como `**Término**: definición` y usa todos los puntos de extensión
de [`@caeher/knowledge-graph-plugin-system`](../../packages/plugin-system/README.md).

```sh
pnpm turbo run build --filter=@caeher/knowledge-graph-example-plugin-glossary
pnpm --filter @caeher/knowledge-graph-example-plugin-glossary start
```

El plugin está en `src/glossary-plugin.ts` y la demostración en `src/main.ts`.
