# @caeher/knowledge-graph-serializer-csv

Exporta nodos, relaciones y comunidades en CSV separados (listos para Gephi y
hojas de cálculo). Las columnas se pueden mapear (`Id`, `Source`, `Target` por
defecto).

Los valores que Excel interpretaría como fórmula (`=`, `+`, `-`, `@`) se
prefijan con `'` al exportar. La importación quita ese prefijo y restaura el
texto original.

En las relaciones, `Type` vale `Directed` o `Undirected` (lo que espera Gephi) y
el tipo de relación va en `Relationship`. Las exportaciones anteriores, con
`Type` y `Directed`, se siguen leyendo. Las columnas desconocidas se importan en
`properties` e `importCsvWithMetrics` devuelve además las columnas `metric:*`.
CSV no distingue un texto vacío de uno ausente: `report.losses` lo avisa.
