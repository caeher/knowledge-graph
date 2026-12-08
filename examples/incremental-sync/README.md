# Actualización incremental

Sincroniza una carpeta con un grafo guardado en SQLite: solo reprocesa lo que cambió, retira la
evidencia de lo que desapareció y conserva lo que añadiste a mano.

```sh
pnpm turbo run build --filter=@caeher/knowledge-graph-example-incremental-sync
pnpm --filter @caeher/knowledge-graph-example-incremental-sync start
```
