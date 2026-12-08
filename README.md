# Knowledge Graph

Base del monorepo para los paquetes de Knowledge Graph. Los paquetes se agregan
cuando tienen una implementación; no hay paquetes vacíos de reserva.

## Requisitos y comandos

Node.js 22 o superior y pnpm **10.24.0**, fijado en `packageManager`. Con Corepack
disponible, ejecutar `corepack enable` para activar pnpm. También se puede instalar
esa versión de pnpm directamente.

```sh
pnpm install
pnpm build
pnpm test
pnpm typecheck
pnpm lint
```

`pnpm check` ejecuta las cuatro verificaciones. `pnpm format` aplica el formato.
En CI se instala con `pnpm install --frozen-lockfile` y se ejecutan las cuatro
verificaciones tanto en Windows como en Linux en cada PR. El lockfile se incluye
en el repositorio.

## Organización

`pnpm-workspace.yaml` descubre `packages/*`, los paquetes anidados en
`packages/{providers,storage,layouts,adapters,integrations}/*`, `apps/*`,
`examples/*`, `tests/*` y `benchmarks`. Cada paquete debe tener un nombre único y declarar sus dependencias
internas con `workspace:*` en su propio `package.json`.

Turborepo ejecuta `build`, `typecheck`, `lint` y `test` después de la misma tarea
en las dependencias. `typecheck` y `test` también compilan las dependencias para
resolver sus exports y declaraciones desde un clon limpio.
Un cambio en un paquete invalida su caché y la de sus
dependientes; los paquetes independientes conservan la suya. Las compilaciones
restauran `dist/**`. Las configuraciones compartidas invalidan todas las tareas.
Cada tarea debe declarar en `turbo.json` cualquier variable de entorno que afecte
su resultado y sus salidas adicionales si se agregan en el futuro.

La raíz verifica las herramientas y las configuraciones. Antes de agregar paquetes,
`pnpm build` no tiene tareas de compilación de producto que ejecutar. Las pruebas
crean y eliminan paquetes temporales para comprobar los globs, el orden de todas
las tareas, la caché y la compilación ESM con declaraciones.

## Agregar un paquete

Ejemplo para un paquete real en `packages/core`, una vez que tenga implementación:

```json
{
  "name": "@caeher/knowledge-graph",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" }
  },
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "typecheck": "tsc --noEmit -p tsconfig.test.json",
    "lint": "eslint src tests",
    "test": "vitest run --typecheck"
  }
}
```

Su `tsconfig.json` debe extender la base con la ruta relativa correspondiente
(`../../../tsconfig.base.json` para un paquete anidado):

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "rootDir": "src", "outDir": "dist" },
  "include": ["src/**/*.ts"]
}
```

Para verificar también sus pruebas, agregar `tsconfig.test.json`:

```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": { "rootDir": ".", "noEmit": true },
  "include": ["src/**/*.ts", "tests/**/*.ts", "vitest.config.ts"]
}
```

Un `vitest.config.ts` local puede reexportar la configuración compartida:

```ts
export { default } from '../../vitest.config.js';
```

Vitest carga esta referencia TypeScript con resolución de extensiones `.js`.
Usar `tests/**/*.test.ts` para pruebas unitarias y propiedades con `fast-check`,
y `tests/**/*.test-d.ts` para aserciones `expectTypeOf`. La tarea `test` debe incluir
`--typecheck` para que esas aserciones se verifiquen con TypeScript. La base activa
`strict`, `noUncheckedIndexedAccess` y `exactOptionalPropertyTypes`, con salida ESM,
declaraciones, mapas de declaraciones y mapas de fuentes. Los imports relativos
de código TypeScript deben usar la extensión `.js` de la salida.

Para ejecutar un paquete de forma independiente:

```sh
pnpm --filter @caeher/knowledge-graph build
pnpm --filter @caeher/knowledge-graph typecheck
pnpm --filter @caeher/knowledge-graph lint
pnpm --filter @caeher/knowledge-graph test
```

## Límites de importación

ESLint aplica `architecture/core-boundaries` a los paquetes núcleo. No pueden importar ni
reexportar providers, storage o adapters, ni depender de otro paquete núcleo fuera del
grafo del [ADR 0001](docs/adr/0001-module-boundaries.md). Las pruebas quedan exentas. La regla cubre imports estáticos, de tipos, dinámicos con
especificador literal y `require` literal. Reconoce rutas relativas, nombres de
categoría y los nombres declarados por los paquetes de esos directorios, incluso
con subrutas. Por ejemplo, `import '@caeher/knowledge-graph-provider-openai'` en el core
hace fallar `pnpm lint`. Los alias personalizados de TypeScript y los nombres de
módulo calculados no se resuelven: usar imports de workspace explícitos para las
dependencias entre paquetes.

La regla `architecture/public-api` se aplica a `apps` y `examples`: solo pueden importar
las rutas que cada paquete declara en `exports`.

## Playground

[`apps/playground`](apps/playground/README.md) permite crear, importar y explorar un grafo sin
claves ni servicios: `pnpm build` y `pnpm --filter @caeher/knowledge-graph-playground dev`.

## Publicación en npm

Los comandos siguen el flujo de [react-tiptap-editor](https://github.com/caeher/react-tiptap-editor/blob/main/package.json),
adaptado al monorepo. Se publican las librerías de `packages/` bajo el scope `@caeher`;
la raíz, el playground, ejemplos, benchmarks, pruebas e `integration-scenarios` siguen privados.
El paquete principal es `@caeher/knowledge-graph` (`packages/core`); los módulos
usan `@caeher/knowledge-graph-<módulo>` (por ejemplo, `@caeher/knowledge-graph-graph-model`).
Iniciar sesión con la cuenta npm `caeher`, propietaria de ese scope. El scope anterior
`@knowledge-graph` requiere una organización independiente y puede provocar E404
si la cuenta no tiene permisos sobre ella.

```sh
npm install @caeher/knowledge-graph @caeher/knowledge-graph-storage-memory
```

```sh
pnpm install --frozen-lockfile
pnpm release:patch              # o release:minor / release:major
pnpm pack:check                 # comprobaciones y simulación, sin publicar
```

`pnpm release` equivale a un incremento patch. También admite una versión estable
explícita (`pnpm release 1.0.0`) y simulación (`pnpm release minor --dry-run`).
Actualiza todos los paquetes públicos y `KNOWLEDGE_GRAPH_VERSION` en conjunto;
conserva las dependencias `workspace:*`, que pnpm convierte al empaquetar.
No crea commits, etiquetas ni changelog: revisar y registrar los cambios de versión
antes de publicar, con la rama principal limpia y sincronizada.

```sh
npm login --registry https://registry.npmjs.org/
npm whoami --registry https://registry.npmjs.org/ # debe mostrar caeher
pnpm publish:npm
```

`pack:check` y `publish:npm` ejecutan `pnpm check` (tipos, lint, pruebas y build).
La publicación usa el registro oficial de npm y acceso público; pnpm omite paquetes
privados y versiones ya publicadas. Las comprobaciones de Git permanecen activas
al publicar. Resolver los conflictos de merge antes de instalar, versionar o validar.

En PowerShell, si la política de ejecución bloquea `pnpm.ps1`, usa
`pnpm.cmd publish:npm` (y `pnpm.cmd` para los demás comandos).

## GitHub Pages

El sitio de documentación se configura en
[caeher.github.io/knowledge-graph](https://caeher.github.io/knowledge-graph/).
Su contenido está en `pages/`; el workflow `GitHub Pages` compila con Jekyll y
despliega al cambiar esa carpeta en `main`, o al ejecutarlo manualmente desde Actions.
En Settings → Pages, la fuente debe ser **GitHub Actions**.

El playground se ejecuta con Next.js y necesita un servidor para sus rutas de API.
El sitio de Pages enlaza las guías y ejemplos del repositorio.

## Ejemplos, aceptación y rendimiento

- [`examples`](examples/README.md): proyectos pequeños que solo usan la API pública.
- [`tests/acceptance`](tests/acceptance/README.md): criterios de aceptación y lista de la API pública.
- [`benchmarks`](benchmarks/README.md): mediciones reproducibles con `pnpm bench`.
