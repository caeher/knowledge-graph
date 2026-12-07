# ADR 0006: Lenguaje — TypeScript en la librería y Python remoto

- **Estado:** aceptado
- **Fecha:** 2026-12-06

## Contexto

Parte del ecosistema de extracción y modelos (spaCy, transformers, notebooks) está en Python.
El monorepo ya fija TypeScript estricto, ESM y herramientas compartidas (ESLint, Vitest,
Turbo). Mezclar runtimes en el mismo paquete npm complicaría la publicación, el tree-shaking
y los límites de arquitectura descritos en [ADR 0001](./0001-module-boundaries.md).

## Decisión

1. **Toda la librería publicada en este monorepo se implementa en TypeScript** (strict,
   sin `any` deliberado en APIs públicas). Los paquetes en `packages/*`, `apps/*` y
   `examples/*` del workspace siguen esta regla.

2. **Python no es dependencia de compilación ni de runtime del núcleo**: no hay bindings
   nativos, no se empaqueta código Python dentro de paquetes npm, no se invoca `python` desde
   `core` ni `pipeline` en el camino por defecto.

3. **Modelos o servicios Python se consumen solo como servicios remotos** mediante HTTP
   (o WebSocket cuando un issue lo defina), implementando un **provider** con
   `execution: 'remote'` y contrato en `contracts` (por ejemplo categorías `entity`,
   `embedding` o `llm`).

4. **Contrato de integración**: request/response JSON versionados, errores mapeados a los
   tipos estandarizados de `contracts`, timeouts y `AbortSignal` respetados desde
   `ProcessingContext`. La URL y credenciales viven en configuración de la app, no en el
   núcleo.

5. **Repositorios Python externos** (si existen) son proyectos separados; este repo puede
   alojar solo especificaciones OpenAPI o ejemplos de curl en documentación, no código
   Python productivo salvo en issues explícitos de ecosistema fuera del alcance núcleo.

## Alternativas descartadas

1. **Pyodide / WASM Python embebido en el bundle**. Descartado para el núcleo: tamaño,
   rendimiento y complejidad de depuración; podría evaluarse en un ejemplo aislado, no en
   `core`.

2. **Child process `python` desde Node en `pipeline` por defecto**. Descartado: acopla
   despliegue, rompe browser y dificulta sandboxing; sustituido por servicio remoto
   explícito.

3. **Monorepo mixto npm + Poetry en cada paquete**. Descartado: duplica CI, versionado y
   límites de dependencia; contradice la base pnpm estricta (#1).

4. **Generar tipos TS desde Python como única fuente de verdad inversa**. Descartado como
   regla global; si se usa en un servicio concreto, será decisión local de ese servicio, no
   del grafo núcleo.

## Consecuencias

- Los equipos de ML despliegan microservicios Python y registran un provider HTTP en la app.
- La calidad de red y versionado de API remota pasa a ser parte operativa del despliegue.
- Issues de extracción en TypeScript usan LLM/API providers; la paridad con pipelines Python
  se valida por contrato HTTP, no por import directo.
- Documentación y ADRs futuros asumen TypeScript para cualquier nuevo paquete del workspace.
