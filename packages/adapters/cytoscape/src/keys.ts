/** En Cytoscape nodos, cajas y relaciones comparten un único espacio de ids. */
export const nodeKey = (id: string): string => `n:${id}`;
export const edgeKey = (id: string): string => `e:${id}`;
export const communityKey = (id: string): string => `c:${id}`;
