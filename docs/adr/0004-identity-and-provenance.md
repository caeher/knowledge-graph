# ADR 0004: Identidad determinista, procedencia y peso vs. confianza

- **Estado:** aceptado
- **Fecha:** 2026-12-06

## Contexto

El mismo documento reprocesado, réplicas en distintos pipelines o fusiones de fuentes deben
producir identidades predecibles cuando el contenido es el mismo, para deduplicar nodos y
relaciones y soportar actualizaciones incrementales. A la vez, cada afirmación en el grafo
debe poder rastrearse hasta **evidencia** (fragmento de documento, URL, offset) y distinguir
**cuánto pesa** una relación frente a **cuánta confianza** tenemos en que sea correcta.

## Decisión

1. **Identificadores deterministas** para entidades canónicas derivadas de contenido:
   - Se define un algoritmo estable (por ejemplo hash criptográfico de una tupla normalizada:
     tipo, etiqueta normalizada, claves de desambiguación acordadas) documentado en
     `graph-model`.
   - Misma entrada canónica → mismo `id`; cambios de contenido material cambian el `id` o
     generan una nueva versión según reglas de merge documentadas en issues de
     `graph-model`.

2. **Procedencia por documento y por mención**:
   - Cada nodo o relación puede llevar una o más referencias de evidencia: identificador de
     documento fuente, rango o chunk, extractor/pipeline que lo produjo, timestamp de
     ingesta.
   - La procedencia es **datos del modelo** (`graph-model`), no metadatos opacos del storage.

3. **Peso (weight)**:
   - Magnitud numérica asociada a la relevancia operativa en el grafo o en un layout
     (fuerza de enlace, score de recuperación, frecuencia). Se usa en ranking, filtrado y
     visualización.
   - Puede cambiar sin invalidar la identidad del hecho (por ejemplo al reponderar búsquedas).

4. **Confianza (confidence)**:
   - Estimación epistémica de que el hecho es correcto (salida del extractor, acuerdo entre
     fuentes, validación humana). Rango acotado y documentado (por ejemplo \[0, 1\]).
   - Distinto del peso: una relación puede tener alto peso en la UI pero baja confianza, o
     viceversa.

5. **Separación en el modelo**: peso y confianza son campos distintos en tipos de relación (y
   opcionalmente nodos); las APIs de consulta permiten filtrar por umbrales independientes.

## Alternativas descartadas

1. **IDs aleatorios (UUID v4) por inserción**. Descartado: impide idempotencia de ingestion y
   complica diff entre ejecuciones del pipeline.

2. **Un solo campo `score` mezclando relevancia y certeza**. Descartado: confunde ranking
   con calidad de extracción y rompe filtros de “solo hechos de alta confianza”.

3. **Procedencia solo en logs externos**. Descartado: el grafo exportado o compartido perdería
   trazabilidad auditable.

4. **Identidad solo por etiqueta textual**. Descartado: colisiones y ambigüedad entre
   entidades homónimas.

## Consecuencias

- Los issues de `graph-model` implementan normalización y funciones de hash como API pública
  estable.
- Los extractores deben adjuntar evidencia mínima acordada; la validación de contratos puede
  exigir procedencia en categorías `entity` y `relationship`.
- Import/export JSON versionado (`core`) debe preservar peso, confianza y evidencia.
- Métricas y layouts documentan qué campo consumen (peso vs. confianza) para evitar
  interpretaciones erróneas en visualización.
