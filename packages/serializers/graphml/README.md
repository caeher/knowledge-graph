# @caeher/knowledge-graph-serializer-graphml

Importación y exportación GraphML 1.0 (Gephi, yEd, NetworkX). El parser XML
rechaza `DOCTYPE`, `ENTITY` y expansiones externas (XXE).

La exportación puede limitarse a un subgrafo y omitir comunidades, procedencia
o métricas; `report.losses` lista lo que se dejó fuera. Comunidades y
procedencia se guardan como datos JSON para el ida y vuelta de todo lo que el
formato admite.
