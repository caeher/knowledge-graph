import type {
  JsonObject,
  JsonValue,
} from '@caeher/knowledge-graph-graph-model';

import type {
  LayoutAlgorithm,
  LayoutComputeInput,
  LayoutComputeOptions,
} from './layout-types.js';

function assignOptional(
  target: { [key: string]: JsonValue },
  key: string,
  value: JsonValue | undefined,
): void {
  if (value !== undefined) {
    target[key] = value;
  }
}

export function layoutParameters(
  algorithm: LayoutAlgorithm,
  input: LayoutComputeInput,
  extras: JsonObject = {},
): JsonObject {
  const options: LayoutComputeOptions = input.options ?? {};
  const parameters: { [key: string]: JsonValue } = {
    algorithm,
    incremental: options.incremental === true,
    fixedNodeCount: Object.keys(input.fixedPositions ?? {}).length,
    nodeCount: input.nodes.length,
    edgeCount: input.edges.length,
  };
  assignOptional(parameters, 'radius', options.radius);
  assignOptional(parameters, 'spacing', options.spacing);
  assignOptional(parameters, 'rootNodeId', options.rootNodeId);
  assignOptional(parameters, 'direction', options.direction);
  assignOptional(parameters, 'layerGap', options.layerGap);
  assignOptional(parameters, 'nodeGap', options.nodeGap);
  assignOptional(parameters, 'z', options.z);
  for (const [key, value] of Object.entries(extras)) {
    parameters[key] = value;
  }
  return parameters;
}
