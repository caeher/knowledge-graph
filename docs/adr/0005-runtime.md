# ADR 0005: Runtime — navegador y Node.js

- **Estado:** aceptado
- **Fecha:** 2026-12-06

## Contexto

La librería se consumirá en aplicaciones web (exploradores, playgrounds), en SSR y en
procesos Node (CLI, workers, servidores). Algunas capacidades requieren APIs solo disponibles
en Node (filesystem, workers pesados, ciertos SDKs nativos). Hay que fijar qué paquetes
deben ser **isomórficos** y cuáles **solo servidor**, para condicionar `exports`,
`execution` en providers y pruebas en CI.

## Decisión

### Paquetes núcleo

| Paquete                  | Navegador | Node.js | Notas                                                                                                                                                       |
| ------------------------ | --------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `graph-model`            | Sí        | Sí      | Lógica pura; sin APIs de Node en la superficie pública.                                                                                                     |
| `contracts`              | Sí        | Sí      | Solo tipos y utilidades ligeras isomórficas.                                                                                                                |
| `event-system`           | Sí        | Sí      | Implementación sin dependencias de Node en el paquete base.                                                                                                 |
| `query-engine`           | Sí        | Sí      | Consultas en memoria y sobre vistas; sin I/O directo.                                                                                                       |
| `pipeline`               | Parcial   | Sí      | Orquestación portable; etapas que usen Node APIs deben vivir en providers `execution: 'local'` marcados solo servidor o ejecutarse en remoto.               |
| `interaction-controller` | Sí        | Sí      | Estado de UI agnóstico; usable en SSR con hidratación.                                                                                                      |
| `core`                   | Parcial   | Sí      | API principal usable en browser para grafos en memoria y providers remotos; arranque con drivers Node-only (filesystem, procesos) queda restringido a Node. |

### Extensiones

| Categoría              | Navegador    | Node.js      | Notas                                                                                                                         |
| ---------------------- | ------------ | ------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `packages/providers/*` | Por provider | Por provider | Cada provider declara `execution: 'local' \| 'remote'` en el contrato. Los remotos (HTTP) son candidatos naturales a browser. |
| `packages/storage/*`   | Raro         | Habitual     | Implementaciones en memoria pueden ser isomórficas; backends con red o disco son Node-first salvo WASM explícito.             |
| `packages/adapters/*`  | Sí           | Sí           | Enlazan con librerías gráficas del DOM o WebGL; pensados para cliente.                                                        |
| `apps/*`, `examples/*` | Según app    | Según app    | Eligen el subconjunto de paquetes compatible con el entorno de build.                                                         |

### Reglas de empaquetado

- Los paquetes marcados como isomórficos no importan módulos `node:*` en código que forme
  parte de su export público.
- `package.json` `exports` puede ofrecer entradas condicionales (`browser` / `node`) cuando
  una misma API tenga implementaciones distintas; la decisión por paquete se documenta en su
  README al crearse.
- Providers con SDK solo Node se registran en apps servidor; el browser usa el mismo
  contrato vía provider `remote` apuntando a un backend.

## Alternativas descartadas

1. **Solo Node para toda la librería**. Descartado: excluye exploradores en el cliente y
   playgrounds sin backend.

2. **Solo browser**. Descartado: pipelines grandes, persistencia y workers requieren Node.

3. **Ocultar la plataforma sin declarar `execution`**. Descartado: errores en runtime al
   instanciar drivers incompatibles.

4. **Duplicar cada paquete en `-browser` y `-node`**. Descartado: duplica mantenimiento;
   preferir isomorfía en núcleo y providers explícitos.

## Consecuencias

- CI debe incluir al menos typecheck/lint de paquetes isomórficos sin tipos Node donde
  corresponda; tests de integración Node-only viven en apps o paquetes servidor.
- La documentación de cada provider/storage indica entornos soportados alineados con
  `execution`.
- Issues de rendimiento (workers, streaming) asumen Node para ejecución pesada local, con
  contratos que permiten equivalentes remotos.
