# @caeher/knowledge-graph-acceptance

Comprueba los criterios de aceptación de la librería desde fuera:

- `functional.test.ts`: grafo a mano y desde documentos, sin providers externos; sustitución de
  providers; actualización incremental; procedencia de cada relación, y tres renderers.
- `packages.test.ts`: cada paquete se empaqueta, se instala en un proyecto vacío y se importa. Solo
  pueden llegar los paquetes del proyecto que declara. Necesita el registro de npm o la caché de
  pnpm.
- `contracts.test.ts`: toda categoría de provider tiene reglas en el kit de pruebas, y todo paquete
  que implementa una las ejecuta.
- `public-api.test.ts`: los nombres que exporta cada paquete. Un cambio aparece en la revisión de
  [`public-api.md`](./public-api.md); si es intencionado, actualízalo con
  `pnpm --filter @caeher/knowledge-graph-acceptance api`.

Los ejemplos de [`examples`](../../examples) se prueban en su propio paquete.
