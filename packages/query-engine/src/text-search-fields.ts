import type { GraphNode, JsonValue } from '@caeher/knowledge-graph-graph-model';

import {
  DEFAULT_TEXT_SEARCH_WEIGHTS,
  type GraphNodeTextSource,
  type TextSearchField,
  type TextSearchFieldWeights,
} from './text-search-types.js';

function jsonText(value: JsonValue): string {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (value === null) {
    return '';
  }
  if (Array.isArray(value)) {
    return value.map((item) => jsonText(item)).join(' ');
  }
  return Object.values(value)
    .map((item) => jsonText(item))
    .join(' ');
}

export function nodeTextFields(node: GraphNode): GraphNodeTextSource {
  return {
    node,
    fields: {
      label: node.label,
      aliases: node.aliases.join(' '),
      content: node.content ?? '',
      properties: jsonText(node.properties),
    },
  };
}

export function resolveFieldWeights(
  weights: TextSearchFieldWeights | undefined,
): Readonly<Record<TextSearchField, number>> {
  return {
    label: weights?.label ?? DEFAULT_TEXT_SEARCH_WEIGHTS.label,
    aliases: weights?.aliases ?? DEFAULT_TEXT_SEARCH_WEIGHTS.aliases,
    content: weights?.content ?? DEFAULT_TEXT_SEARCH_WEIGHTS.content,
    properties: weights?.properties ?? DEFAULT_TEXT_SEARCH_WEIGHTS.properties,
  };
}

export const TEXT_SEARCH_FIELDS: readonly TextSearchField[] = [
  'label',
  'aliases',
  'content',
  'properties',
];
