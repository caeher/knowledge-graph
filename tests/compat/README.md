# @caeher/knowledge-graph-compat

Ejecuta el mismo escenario sobre combinaciones representativas de almacenamiento de grafo,
vectores y caché, y lo compara con el resultado en memoria. También comprueba la reparación
tras un fallo del almacenamiento vectorial y el traslado entre motores.

Necesita Docker. Sin él solo se prueban los motores locales; con `KG_REQUIRE_CONTAINERS=1`,
como en CI, la ausencia de Docker es un error.

`pnpm --filter @caeher/knowledge-graph-compat capabilities` regenera
[`docs/storage-capabilities.md`](../../docs/storage-capabilities.md) a partir de lo que declara
cada provider.
