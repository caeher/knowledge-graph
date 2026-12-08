# Ejemplo con JavaScript puro

Explorador sin framework ni paquete de integración. `main.js` conecta el
controlador con `svg-adapter.js`, un adaptador mínimo que dibuja un `GraphView`
en SVG y avisa de los clics.

Desde la raíz del monorepo:

```sh
pnpm build
npx --yes serve .
```

Luego visita `/examples/vanilla/`. El navegador carga los módulos con un
`importmap`, sin empaquetador.
