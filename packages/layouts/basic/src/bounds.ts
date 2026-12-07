import type { LayoutBounds, LayoutPosition } from './layout-types.js';

export function computeBounds(positions: {
  readonly [nodeId: string]: LayoutPosition;
}): LayoutBounds {
  const values = Object.values(positions);
  if (values.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  let hasZ = false;
  for (const position of values) {
    if (position === undefined) {
      continue;
    }
    if (position.x < minX) minX = position.x;
    if (position.y < minY) minY = position.y;
    if (position.x > maxX) maxX = position.x;
    if (position.y > maxY) maxY = position.y;
    if (position.z !== undefined) {
      hasZ = true;
      if (position.z < minZ) minZ = position.z;
      if (position.z > maxZ) maxZ = position.z;
    }
  }
  const base: LayoutBounds = { minX, minY, maxX, maxY };
  if (!hasZ) {
    return base;
  }
  return { ...base, minZ, maxZ };
}
