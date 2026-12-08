# Almacenamiento vectorial propio

`src/map-vector-storage.ts` implementa `VectorStorageProvider` fuera del proyecto, solo con
paquetes públicos, y comprueba que cumple el contrato con
[`@knowledge-graph/testing`](../../packages/testing/README.md).

```sh
pnpm turbo run build --filter=@knowledge-graph/example-custom-vector-storage
pnpm --filter @knowledge-graph/example-custom-vector-storage start # informe sin ejecutor
pnpm --filter @knowledge-graph/example-custom-vector-storage test  # una prueba por regla
```
