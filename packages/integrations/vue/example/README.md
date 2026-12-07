# Ejemplo Vue

Sirve la carpeta del paquete (después de `pnpm build` en el monorepo) y abre
`example/index.html`. Vue entra por CDN (`esm.sh`); es `peerDependency` y no
está instalado en este paquete.

```sh
npx --yes serve ..
```

Luego visita `/example/`.
