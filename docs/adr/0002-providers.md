# ADR 0002: Providers — contratos, registro y selección por nombre

- **Estado:** aceptado
- **Fecha:** 2026-12-06

## Contexto

Knowledge Graph integra muchas capacidades intercambiables: parsers, chunking, embeddings,
LLM, almacenamiento de grafo y vectorial, layouts, etc. Cada categoría tendrá varias
implementaciones (OpenAI, Ollama, memoria local, Neo4j, etc.). El núcleo debe orquestar
sin conocer tipos concretos de cada driver.

El ecosistema Laravel resuelve esto con **contratos**, **configuración por nombre** y un
**manager** que instancia el driver elegido. Se necesita el mismo modelo mental para este
proyecto, alineado con el paquete `contracts` y la frontera descrita en
[ADR 0001](./0001-module-boundaries.md).

## Decisión

1. **Contrato común** (`Provider` en `@caeher/knowledge-graph-contracts`): cada implementación
   expone `name`, `version`, `kind` (categoría), `capabilities` (lista tipada),
   `execution` (`local` | `remote`), y opcionalmente `initialize`, `healthCheck` y `dispose`.

2. **Capacidades declaradas**: cada categoría define un conjunto de capacidades opcionales
   (por ejemplo streaming, structured output, batch). El consumidor usa `supports()` y
   `assertCapability()` antes de invocar una operación; la ausencia de capacidad produce un
   error tipado, no un fallo silencioso.

3. **Registro por nombre**: el `core` mantiene un registro (mapa categoría → nombre →
   fábrica o instancia). Los paquetes `packages/providers/*` exportan una función de
   registro o un descriptor consumido en el arranque de la aplicación, **sin ser importados
   desde `core` ni `contracts`**.

4. **Selección por configuración**: la configuración del grafo (objeto o archivo) elige el
   driver por **string** por categoría, al estilo `'llm' => 'openai'`. El manager resuelve
   el nombre, valida `kind` y capacidades mínimas, y devuelve la instancia lista.

5. **Contexto de ejecución**: `ProviderContext` (logger, emisor de eventos, resolución de
   otros providers) y `ProcessingContext` (`AbortSignal`, espacio de trabajo, id de
   ejecución) se inyectan en cada llamada; los providers no buscan dependencias globales.

6. **Extensión del mapa de categorías**: nuevas categorías se registran desde paquetes
   externos mediante tipos genéricos o augmentación del mapa, sin editar el código fuente
   de `contracts` para cada categoría futura (detalle de API en issues de `contracts`).

## Alternativas descartadas

1. **Imports estáticos del driver por defecto en `core`** (por ejemplo `import OpenAI from
'@caeher/knowledge-graph-provider-openai'`). Descartado: acoplamiento y violación de límites de
   lint; imposibilita árboles de dependencias mínimos en el navegador.

2. **Service locator global sin tipos**. Descartado: oculta dependencias, dificulta pruebas
   y pierde comprobación en tiempo de compilación de categorías y capacidades.

3. **Un provider monolítico “hace todo”**. Descartado: no permite combinar, por ejemplo,
   chunking local con LLM remoto y almacenamiento en memoria.

4. **Descubrimiento automático por filesystem** en tiempo de ejecución en el núcleo.
   Descartado: incompatible con empaquetado estricto ESM, tree-shaking y entornos browser
   sin acceso al disco; el registro explícito en la app es el punto de ensamblaje.

## Consecuencias

- Cada nuevo driver vive en `packages/providers/<nombre>` (o storage/layout según categoría),
  implementa interfaces de `contracts` y se registra en la app o ejemplo.
- La documentación de configuración debe listar nombres estables por driver; los nombres son
  parte del contrato público del paquete provider.
- Los tests de conformidad (issues posteriores) validan un driver contra la suite de su
  categoría sin arrancar todo el `core`.
- Errores de configuración (nombre desconocido, categoría incorrecta, capacidad faltante)
  deben fallar en `initialize` o al resolver el provider, no en medio de un pipeline opaco.
