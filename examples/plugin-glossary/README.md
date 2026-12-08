# Plugin de ejemplo: glosario

Extrae definiciones escritas como `**Término**: definición` y usa todos los puntos de extensión
de [`@knowledge-graph/plugin-system`](../../packages/plugin-system/README.md).

```sh
pnpm turbo run build --filter=@knowledge-graph/example-plugin-glossary
pnpm --filter @knowledge-graph/example-plugin-glossary start
```

El plugin está en `src/glossary-plugin.ts` y la demostración en `src/main.ts`.
