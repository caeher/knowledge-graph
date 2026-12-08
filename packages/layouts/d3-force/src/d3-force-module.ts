import * as d3 from 'd3-force-3d';

/** Nodo de la simulación: d3 escribe en él su posición y su velocidad. */
export interface D3Node {
  readonly index: number;
  x: number;
  y: number;
  z?: number;
  vx: number;
  vy: number;
  vz?: number;
  fx?: number;
  fy?: number;
  fz?: number;
}

export interface D3Link {
  readonly source: number | D3Node;
  readonly target: number | D3Node;
  readonly weight: number;
}

export type D3Force = (alpha: number) => void;

export interface D3Simulation {
  stop(): D3Simulation;
  tick(iterations: number): D3Simulation;
  alpha(value: number): D3Simulation;
  alphaMin(value: number): D3Simulation;
  alphaDecay(value: number): D3Simulation;
  velocityDecay(value: number): D3Simulation;
  randomSource(source: () => number): D3Simulation;
  force(name: string, force: D3Force | null): D3Simulation;
}

export interface D3LinkForce extends D3Force {
  distance(value: number): D3LinkForce;
  strength(value: (link: D3Link, index: number) => number): D3LinkForce;
}

export interface D3ManyBodyForce extends D3Force {
  strength(value: number): D3ManyBodyForce;
  theta(value: number): D3ManyBodyForce;
  distanceMax(value: number): D3ManyBodyForce;
}

export interface D3AxisForce extends D3Force {
  strength(value: number): D3AxisForce;
}

/** Parte de `d3-force-3d` que usa este paquete. */
export interface D3ForceModule {
  forceSimulation(nodes: D3Node[], dimensions: number): D3Simulation;
  forceLink(links: D3Link[]): D3LinkForce;
  forceManyBody(): D3ManyBodyForce;
  forceCollide(radius: (node: D3Node) => number): D3Force;
  forceX(x: number): D3AxisForce;
  forceY(y: number): D3AxisForce;
  forceZ(z: number): D3AxisForce;
}

export const d3Force = d3 as unknown as D3ForceModule;
