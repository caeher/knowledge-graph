import { expandsNeighbors, resolveNodeTypes } from './fluent-query-execute.js';
import type {
  GraphFluentPlanStep,
  GraphFluentQueryDefinition,
  GraphFluentQueryPlan,
} from './fluent-query-types.js';
import { parseFluentWhereClauses } from './fluent-where.js';

/** Describe los pasos que realiza `execute()` y dónde se resuelve cada uno. */
export function planFluentQuery(
  definition: GraphFluentQueryDefinition,
): GraphFluentQueryPlan {
  const steps: GraphFluentPlanStep[] = [];
  const where = parseFluentWhereClauses(definition.where);
  const hasWhere = (definition.where?.length ?? 0) > 0;
  const hasTypes = resolveNodeTypes(definition) !== undefined;

  if (definition.nodes?.ids !== undefined) {
    steps.push({
      id: 'get-nodes',
      description: 'Obtener por lotes los nodos indicados por identificador.',
      target: 'storage',
    });
    if (hasTypes) {
      steps.push({
        id: 'filter-types-memory',
        description: 'Filtrar por tipo los nodos obtenidos.',
        target: 'memory',
      });
    }
    if (hasWhere) {
      steps.push({
        id: 'filter-where-memory',
        description: 'Aplicar el where completo a los nodos obtenidos.',
        target: 'memory',
      });
    }
  } else {
    steps.push({
      id: hasTypes ? 'list-nodes' : 'list-all-nodes',
      description: hasTypes
        ? 'Listar nodos filtrando por tipo.'
        : 'Listar todos los nodos.',
      target: 'storage',
    });
    if (where.storageFilter !== undefined) {
      steps.push({
        id: 'filter-where-storage',
        description: 'Aplicar al listar las condiciones sobre propiedades.',
        target: 'storage',
      });
    }
    if (hasWhere && !where.fullyDelegated) {
      steps.push({
        id: 'filter-where-memory',
        description:
          'Aplicar condiciones sobre campos raíz y lógica no delegable.',
        target: 'memory',
      });
    }
  }

  if (definition.semantic !== undefined) {
    steps.push({
      id: 'semantic-search',
      description:
        'Buscar por significado en el almacenamiento vectorial del espacio de embeddings activo.',
      target: 'storage',
    });
  }

  if (definition.search !== undefined) {
    steps.push({
      id: 'text-search',
      description:
        'Buscar por nombre, alias o contenido con BM25, prefijos y tolerancia a acentos.',
      target: 'memory',
    });
  }

  if (expandsNeighbors(definition)) {
    steps.push({
      id: 'expand-neighbors',
      description:
        (definition.relationshipTypes?.length ?? 0) > 0
          ? 'Expandir por niveles filtrando por tipo de relación.'
          : 'Expandir el vecindario por niveles.',
      target: 'storage',
    });
    if (
      definition.minConfidence !== undefined ||
      definition.minWeight !== undefined
    ) {
      steps.push({
        id: 'filter-edges-memory',
        description:
          'Descartar en cada nivel relaciones bajo el peso o confianza mínimos.',
        target: 'memory',
      });
    }
  }

  steps.push({
    id: 'order-results',
    description:
      (definition.orderBy?.length ?? 0) > 0
        ? 'Ordenar los resultados por los campos indicados.'
        : 'Ordenar los resultados por identificador.',
    target: 'memory',
  });
  if (definition.limit !== undefined || definition.after !== undefined) {
    steps.push({
      id: 'paginate-memory',
      description: 'Aplicar límite y cursor sobre los resultados ordenados.',
      target: 'memory',
    });
  }

  return { definition, steps };
}
