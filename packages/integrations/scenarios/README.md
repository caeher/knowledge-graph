# @caeher/knowledge-graph-integration-scenarios

Escenarios de prueba comunes a todas las integraciones de framework. Es un
paquete interno: solo se usa como `devDependency`.

Cada integración monta con su framework una sonda (`ProbeSetup`) que muestra la
selección, el zoom, el número de nodos, la búsqueda y una consulta en elementos
`data-part`. `CLIENT_SCENARIOS` comprueba actualizaciones, cancelación, errores,
búsqueda y liberación de suscripciones; `runServerScenario`, el renderizado en
servidor. No dependen de ningún ejecutor de pruebas.
