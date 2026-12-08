import type {
  Community,
  GraphMetadata,
  JsonObject,
  JsonValue,
} from '@caeher/knowledge-graph-graph-model';

export const GRAPHSON_VERSIONS = ['1.0', '2.0', '3.0'] as const;

export type GraphsonVersion = (typeof GRAPHSON_VERSIONS)[number];

export interface GraphsonExportOptions {
  readonly version: GraphsonVersion;
}

export interface GraphsonTypedValue {
  readonly '@type': string;
  readonly '@value': unknown;
}

export interface Graphson1VertexProperty {
  readonly id: number;
  readonly value: JsonValue;
}

export interface Graphson1Vertex {
  readonly id: string;
  readonly label: string;
  readonly type: 'vertex';
  readonly properties: {
    readonly [key: string]: readonly Graphson1VertexProperty[];
  };
}

export interface Graphson1Edge {
  readonly id: string;
  readonly label: string;
  readonly type: 'edge';
  readonly inV: string;
  readonly outV: string;
  readonly inVLabel: string;
  readonly outVLabel: string;
  readonly properties: JsonObject;
}

export interface GraphsonDocument {
  readonly version: GraphsonVersion;
  readonly metadata: GraphMetadata;
  readonly vertices: readonly unknown[];
  readonly edges: readonly unknown[];
  readonly communities: readonly Community[];
}

export type { JsonObject, JsonValue };
