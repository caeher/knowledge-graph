# Ejemplo React

Compila el monorepo y sirve la carpeta `packages`, porque el ejemplo carga
también los paquetes de los que depende. React entra por CDN (`esm.sh`).

```sh
pnpm build
npx --yes serve packages
```

Luego visita `/integrations/react/example/`.
