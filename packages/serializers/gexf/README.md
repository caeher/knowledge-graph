# @caeher/knowledge-graph-serializer-gexf

Importación y exportación GEXF 1.2 (Gephi, NetworkX) con `viz:position`,
`viz:color` y `viz:size` opcionales. El parser XML no resuelve DTDs ni
entidades externas.

Comunidades, metadatos y procedencia viajan en `<kg:payload>` para el ida y
vuelta; Gephi ignora ese nodo y sigue abriendo el grafo.
