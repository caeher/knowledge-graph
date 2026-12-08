# Benchmarks

```sh
pnpm bench
```

Compila, arranca las bases de datos en Docker, mide 1 000, 10 000 y 100 000 nodos y escribe
[`RESULTS.md`](./RESULTS.md) y `results/latest.json`. Los datos salen de una semilla fija.

Para una parte (los resultados se muestran en la consola y no sustituyen los publicados):

```sh
pnpm bench --sizes 1000,10000 --only vectors/qdrant
pnpm bench --local # sin Docker: memoria, SQLite y algoritmos
```

La ejecución completa dura más de una hora. Si se corta, `pnpm bench --resume` continúa después del
último caso terminado; conviene usarlo solo en la misma máquina y con el mismo código.

`--timeout` (segundos) y `--heap` (MB) cambian los límites de cada caso.

## Cómo se mide

- Cada caso se ejecuta en su propio proceso, con límite de tiempo y de memoria. Si los supera
  queda registrado como «no terminó a tiempo» o «agotó la memoria», con lo que llegó a medir.
- El grafo tiene grados muy desiguales y grupos densos. Los vectores, de 128 dimensiones, se
  agrupan por temas.
- El acierto es la proporción de los 10 vecinos reales, calculados con todos los vectores, que
  devuelve el motor. Una búsqueda vectorial no puede registrarse sin él.
- La primera construcción y las sincronizaciones se miden una sola vez: sus percentiles coinciden.
- La memoria es la del proceso de Node, incluidos los datos sintéticos, pero no la de los
  servidores. Estos usan su configuración por defecto y comparten máquina con el cliente.

## Regresiones

CI repite el tamaño menor sin bases de datos y lo compara con `results/baseline.json`. Corrige los
tiempos por la velocidad de la máquina y falla si una operación tarda más del triple y más de
50 ms, si un caso deja de terminar o si baja la tasa de acierto. Tras un cambio esperado:

```sh
pnpm bench --sizes 1000 --local --update-baseline
```
