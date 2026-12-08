# @caeher/knowledge-graph-e2e

Corpus de referencia y pruebas end-to-end de calidad de extracción. Detectan
regresiones en entidades, relaciones y resolución, no solo errores de ejecución.

El corpus es original, con licencia CC0, y cubre notas enlazadas, documentos en
español e inglés y un repositorio de código pequeño. Las pruebas usan providers
locales y respuestas grabadas: no hay red ni claves.

Una caída de precisión o cobertura por debajo del umbral hace fallar la suite y
enumera las diferencias frente al grafo esperado.
