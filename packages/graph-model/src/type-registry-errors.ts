export type GraphTypeRegistryErrorCode =
  | 'duplicate_type_registration'
  | 'unregistered_node_type'
  | 'unregistered_edge_type'
  | 'edge_source_type_not_allowed'
  | 'edge_target_type_not_allowed'
  | 'edge_endpoint_unknown'
  | 'invalid_properties';

export class GraphTypeRegistryError extends Error {
  readonly code: GraphTypeRegistryErrorCode;

  constructor(
    code: GraphTypeRegistryErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'GraphTypeRegistryError';
    this.code = code;
  }
}
