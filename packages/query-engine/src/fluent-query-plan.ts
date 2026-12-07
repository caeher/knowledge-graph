import type {
  GraphFluentQueryDefinition,
  GraphFluentQueryPlan,
  GraphFluentPlanStep,
} from './fluent-query-types.js';
import { parseFluentWhereClauses } from './fluent-where.js';
import type { GraphQuerySource } from './graph-query-source.js';

function hasDelegableListNodes(source: GraphQuerySource): boolean {
  return typeof source.listNodes === 'function';
}

export function planFluentQuery(
  definition: GraphFluentQueryDefinition,
  source: GraphQuerySource,
): GraphFluentQueryPlan {
  const steps: GraphFluentPlanStep[] = [];
  const parsedWhere = parseFluentWhereClauses(definition.where);
  const hasWhere =
    definition.where !== undefined && definition.where.length > 0;
  const hasNeighbors =
    definition.neighbors !== undefined && (definition.neighbors.depth ?? 1) > 0;
  const hasEdgeThresholds =
    definition.minConfidence !== undefined ||
    definition.minWeight !== undefined;
  const hasRelationships =
    definition.relationshipTypes !== undefined &&
    definition.relationshipTypes.length > 0;

  if (definition.nodes !== undefined) {
    if (hasDelegableListNodes(source)) {
      steps.push({
        id: 'list-nodes',
        description: 'Listar nodos candidatos por tipo o identificadores.',
        target: 'storage',
      });
    } else {
      steps.push({
        id: 'list-nodes',
        description: 'Recorrer el índice en memoria para seleccionar nodos.',
        target: 'memory',
      });
    }
  }

  if (hasWhere) {
    if (
      parsedWhere.storageFilter !== undefined &&
      hasDelegableListNodes(source)
    ) {
      steps.push({
        id: 'filter-where-storage',
        description:
          'Aplicar predicados delegables del where en el almacenamiento.',
        target: 'storage',
      });
    }
    steps.push({
      id: 'filter-where-memory',
      description:
        'Aplicar predicados de campos raíz y lógica no delegable en memoria.',
      target: 'memory',
    });
  }

  if (hasNeighbors) {
    steps.push({
      id: 'expand-neighbors',
      description:
        'Expandir vecindario por niveles usando getNeighbors del almacenamiento.',
      target: 'storage',
    });
  }

  if (hasRelationships || hasEdgeThresholds) {
    steps.push({
      id: 'filter-edges-memory',
      description:
        'Filtrar aristas por tipo, peso mínimo o confianza mínima en memoria.',
      target: 'memory',
    });
  }

  if (definition.orderBy !== undefined && definition.orderBy.length > 0) {
    steps.push({
      id: 'order-results',
      description: 'Ordenar resultados en memoria.',
      target: 'memory',
    });
  }

  if (definition.limit !== undefined || definition.after !== undefined) {
    if (hasNeighbors || definition.orderBy !== undefined || hasEdgeThresholds) {
      steps.push({
        id: 'paginate-memory',
        description:
          'Paginar por cursor sobre el conjunto materializado en memoria.',
        target: 'memory',
      });
    } else if (hasDelegableListNodes(source)) {
      steps.push({
        id: 'paginate-storage',
        description: 'Delegar límite y cursor al listado del almacenamiento.',
        target: 'storage',
      });
    } else {
      steps.push({
        id: 'paginate-memory',
        description: 'Paginar por cursor sobre el conjunto en memoria.',
        target: 'memory',
      });
    }
  }

  if (steps.length === 0) {
    steps.push({
      id: 'list-all-nodes',
      description: 'Listar nodos sin filtros explícitos.',
      target: hasDelegableListNodes(source) ? 'storage' : 'memory',
    });
  }

  return { definition, steps };
}
