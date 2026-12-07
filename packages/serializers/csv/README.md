# @knowledge-graph/serializer-csv

Exporta nodos, relaciones y comunidades en CSV separados (listos para Gephi y
hojas de cálculo). Las columnas se pueden mapear (`Id`, `Source`, `Target` por
defecto).

Los valores que Excel interpretaría como fórmula (`=`, `+`, `-`, `@`) se
prefijan con `'` al exportar. La importación quita ese prefijo y restaura el
texto original.
