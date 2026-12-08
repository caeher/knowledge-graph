import { createPlanetsGraph, createPrompt } from './graphrag.js';

await using graph = await createPlanetsGraph();
console.log(await createPrompt(graph, '¿Cuánto dura el año de Mercurio?'));
