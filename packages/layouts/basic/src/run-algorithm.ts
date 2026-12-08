import type { JsonObject } from '@caeher/knowledge-graph-graph-model';

import { circularLayout } from './algorithms/circular.js';
import {
  hierarchicalLayout,
  hierarchicalLayers,
} from './algorithms/hierarchical.js';
import { layersToJson } from './algorithms/graph-walk.js';
import {
  radialDistances,
  radialLayout,
  resolveRootNodeId,
} from './algorithms/radial.js';
import { gridLayout } from './algorithms/grid.js';
import { assembleLayout } from './assemble.js';
import type {
  GraphLayout,
  LayoutAlgorithm,
  LayoutComputeInput,
} from './layout-types.js';

function jsonToDistanceMap(
  value: JsonObject[string] | undefined,
): Map<string, number> | undefined {
  if (
    value === undefined ||
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    return undefined;
  }
  const distances = new Map<string, number>();
  for (const [id, depth] of Object.entries(value)) {
    if (typeof depth === 'number' && Number.isFinite(depth)) {
      distances.set(id, depth);
    }
  }
  return distances;
}

export function runAlgorithm(
  input: LayoutComputeInput,
  structure?: JsonObject,
): GraphLayout {
  switch (input.algorithm) {
    case 'circular':
      return circularLayout(input);
    case 'grid':
      return gridLayout(input);
    case 'radial': {
      const distances =
        jsonToDistanceMap(structure?.rings) ?? radialDistances(input);
      return radialLayout(input, distances);
    }
    case 'hierarchical': {
      const layers =
        jsonToDistanceMap(structure?.layers) ?? hierarchicalLayers(input);
      return hierarchicalLayout(input, layers);
    }
    default: {
      const _exhaustive: never = input.algorithm;
      throw new Error(`Unhandled layout algorithm: ${String(_exhaustive)}`);
    }
  }
}

export function structureOnly(input: LayoutComputeInput): {
  readonly layout: GraphLayout;
  readonly structure: JsonObject;
} {
  switch (input.algorithm) {
    case 'radial': {
      const rings = layersToJson(radialDistances(input));
      const rootNodeId = resolveRootNodeId(input);
      const extras: { [key: string]: JsonObject[string] } = { rings };
      if (rootNodeId !== undefined) {
        extras.rootNodeId = rootNodeId;
      }
      extras.radius = input.options?.radius ?? 80;
      return {
        layout: assembleLayout('radial', input, {}, extras),
        structure: { rings },
      };
    }
    case 'hierarchical': {
      const layers = layersToJson(hierarchicalLayers(input));
      return {
        layout: assembleLayout(
          'hierarchical',
          input,
          {},
          {
            layers,
            direction: input.options?.direction ?? 'tb',
            layerGap: input.options?.layerGap ?? 100,
            nodeGap: input.options?.nodeGap ?? 80,
          },
        ),
        structure: { layers },
      };
    }
    case 'circular':
    case 'grid':
      return { layout: runAlgorithm(input), structure: {} };
    default: {
      const _exhaustive: never = input.algorithm;
      throw new Error(`Unhandled layout algorithm: ${String(_exhaustive)}`);
    }
  }
}

export function algorithmNeedsStructure(algorithm: LayoutAlgorithm): boolean {
  switch (algorithm) {
    case 'radial':
    case 'hierarchical':
      return true;
    case 'circular':
    case 'grid':
      return false;
    default: {
      const _exhaustive: never = algorithm;
      throw new Error(`Unhandled layout algorithm: ${String(_exhaustive)}`);
    }
  }
}
