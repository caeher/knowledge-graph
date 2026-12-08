# Notas enlazadas

Lee una carpeta de notas al estilo de Obsidian ([`vault`](./vault)) y la convierte en un grafo con
sus enlaces `[[nota]]`, etiquetas y retroenlaces. Una nota enlazada que no existe aparece como
pendiente.

```sh
pnpm turbo run build --filter=@caeher/knowledge-graph-example-obsidian-notes
pnpm --filter @caeher/knowledge-graph-example-obsidian-notes start
```

Con otra carpeta: `pnpm --filter @caeher/knowledge-graph-example-obsidian-notes start /ruta/a/mis/notas`.
