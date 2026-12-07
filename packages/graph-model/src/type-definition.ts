import type { JsonObject } from './json.js';

export type PropertiesValidator = (properties: JsonObject) => void;

/** Definición registrada de un tipo de nodo. */
export interface NodeTypeDefinition {
  readonly type: string;
  readonly validateProperties?: PropertiesValidator;
}

/** Definición registrada de un tipo de relación. */
export interface EdgeTypeDefinition {
  readonly type: string;
  /** Dirección por defecto cuando la arista no indica `directed`. */
  readonly directed?: boolean;
  readonly allowedSourceTypes?: readonly string[];
  readonly allowedTargetTypes?: readonly string[];
  readonly validateProperties?: PropertiesValidator;
}

export function nodeTypeDefinitionsEqual(
  a: NodeTypeDefinition,
  b: NodeTypeDefinition,
): boolean {
  if (a.type !== b.type) {
    return false;
  }
  if (a.validateProperties !== b.validateProperties) {
    return false;
  }
  return true;
}

export function edgeTypeDefinitionsEqual(
  a: EdgeTypeDefinition,
  b: EdgeTypeDefinition,
): boolean {
  if (a.type !== b.type) {
    return false;
  }
  if (a.directed !== b.directed) {
    return false;
  }
  if (a.validateProperties !== b.validateProperties) {
    return false;
  }
  if (!stringArraysEqual(a.allowedSourceTypes, b.allowedSourceTypes)) {
    return false;
  }
  if (!stringArraysEqual(a.allowedTargetTypes, b.allowedTargetTypes)) {
    return false;
  }
  return true;
}

function stringArraysEqual(
  left: readonly string[] | undefined,
  right: readonly string[] | undefined,
): boolean {
  if (left === undefined && right === undefined) {
    return true;
  }
  if (left === undefined || right === undefined) {
    return false;
  }
  if (left.length !== right.length) {
    return false;
  }
  return left.every((value, index) => value === right[index]);
}
