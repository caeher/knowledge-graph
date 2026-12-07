import { paletteIndex } from './hash.js';
import type { GraphViewTheme } from './types.js';

/** Paleta de comunidades en tema claro (índice estable por id). */
export const LIGHT_COMMUNITY_PALETTE = [
  '#4e79a7',
  '#f28e2b',
  '#e15759',
  '#76b7b2',
  '#59a14f',
  '#edc948',
  '#b07aa1',
  '#ff9da7',
  '#9c755f',
  '#bab0ab',
  '#86bcb6',
  '#d37295',
] as const;

/** Paleta de comunidades en tema oscuro. */
export const DARK_COMMUNITY_PALETTE = [
  '#8ab1d4',
  '#f6b26b',
  '#ea8688',
  '#a8d4d0',
  '#86c57a',
  '#f4dc7a',
  '#c9a3c0',
  '#ffc1c8',
  '#c4a48c',
  '#d4cdc4',
  '#aed9d4',
  '#e69ab6',
] as const;

export const LIGHT_TYPE_PALETTE = [
  '#3b6d9a',
  '#c47a22',
  '#b44547',
  '#4f8f8a',
  '#3d7a38',
  '#b89620',
  '#84597a',
  '#7a5a48',
] as const;

export const DARK_TYPE_PALETTE = [
  '#7ea8cc',
  '#e09a4e',
  '#d47375',
  '#7eb8b3',
  '#6caf66',
  '#d4bc55',
  '#b085a6',
  '#b08a72',
] as const;

export const LIGHT_UNASSIGNED_FILL = '#9aa3ad';
export const DARK_UNASSIGNED_FILL = '#6b7380';
export const LIGHT_EDGE_STROKE = '#5c6570';
export const DARK_EDGE_STROKE = '#c5ccd4';

export function communityPalette(theme: GraphViewTheme): readonly string[] {
  switch (theme) {
    case 'light':
      return LIGHT_COMMUNITY_PALETTE;
    case 'dark':
      return DARK_COMMUNITY_PALETTE;
    default: {
      const _exhaustive: never = theme;
      throw new Error(`Unhandled theme: ${String(_exhaustive)}`);
    }
  }
}

export function typePalette(theme: GraphViewTheme): readonly string[] {
  switch (theme) {
    case 'light':
      return LIGHT_TYPE_PALETTE;
    case 'dark':
      return DARK_TYPE_PALETTE;
    default: {
      const _exhaustive: never = theme;
      throw new Error(`Unhandled theme: ${String(_exhaustive)}`);
    }
  }
}

export function communityColor(
  communityId: string,
  theme: GraphViewTheme,
): string {
  const palette = communityPalette(theme);
  const color = palette[paletteIndex(communityId, palette.length)];
  if (color === undefined) {
    return unassignedFill(theme);
  }
  return color;
}

export function typeColor(type: string, theme: GraphViewTheme): string {
  const palette = typePalette(theme);
  const color = palette[paletteIndex(type, palette.length)];
  if (color === undefined) {
    return unassignedFill(theme);
  }
  return color;
}

export function unassignedFill(theme: GraphViewTheme): string {
  switch (theme) {
    case 'light':
      return LIGHT_UNASSIGNED_FILL;
    case 'dark':
      return DARK_UNASSIGNED_FILL;
    default: {
      const _exhaustive: never = theme;
      throw new Error(`Unhandled theme: ${String(_exhaustive)}`);
    }
  }
}

export function defaultEdgeStroke(theme: GraphViewTheme): string {
  switch (theme) {
    case 'light':
      return LIGHT_EDGE_STROKE;
    case 'dark':
      return DARK_EDGE_STROKE;
    default: {
      const _exhaustive: never = theme;
      throw new Error(`Unhandled theme: ${String(_exhaustive)}`);
    }
  }
}
