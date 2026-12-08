import type { GraphNode } from '@caeher/knowledge-graph-graph-model';

export type TextSearchField = 'label' | 'aliases' | 'content' | 'properties';

export type TextSearchMode = 'relevance' | 'prefix' | 'fuzzy';

export type TextSearchFieldWeights = {
  readonly [K in TextSearchField]?: number | undefined;
};

export const DEFAULT_TEXT_SEARCH_WEIGHTS: Readonly<
  Record<TextSearchField, number>
> = {
  label: 3,
  aliases: 2,
  content: 1,
  properties: 0.5,
};

export interface TextSearchSnippet {
  readonly field: TextSearchField;
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

export interface TextSearchHit {
  readonly nodeId: string;
  readonly score: number;
  readonly snippets: readonly TextSearchSnippet[];
}

export interface TextSearchQueryOptions {
  readonly fields?: TextSearchFieldWeights | undefined;
  readonly mode?: TextSearchMode | undefined;
  readonly locale?: string | undefined;
  readonly minScore?: number | undefined;
}

export interface GraphFluentTextSearch {
  readonly text: string;
  readonly fields?: TextSearchFieldWeights | undefined;
  readonly mode?: TextSearchMode | undefined;
  readonly locale?: string | undefined;
  readonly minScore?: number | undefined;
}

export interface GraphNodeTextSource {
  readonly node: GraphNode;
  readonly fields: Readonly<Record<TextSearchField, string>>;
}
