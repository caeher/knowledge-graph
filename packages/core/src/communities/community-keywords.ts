import { compareIds } from '@caeher/knowledge-graph-contracts';
import type { GraphNode } from '@caeher/knowledge-graph-graph-model';

const STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'are',
  'was',
  'el',
  'la',
  'los',
  'las',
  'del',
  'una',
  'uno',
  'que',
  'con',
  'por',
  'para',
]);

/** Conserva acentos y alfabetos no latinos: los términos acaban en el nombre. */
export function tokenizeCommunityText(text: string): string[] {
  return (
    text
      .normalize('NFC')
      .toLowerCase()
      .match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
  ).filter(
    (token) =>
      token.length >= (/[^\p{Script=Latin}\p{N}]/u.test(token) ? 2 : 3) &&
      !STOPWORDS.has(token),
  );
}

function nodeText(node: GraphNode): string {
  return [node.label, ...node.aliases, node.content ?? ''].join(' ');
}

export interface CommunityKeywordIndex {
  /** Términos frecuentes en los miembros y raros en el resto del grafo. */
  distinctive(
    memberNodeIds: readonly string[],
    limit?: number,
  ): readonly string[];
}

/** Analiza cada nodo una sola vez, sea cual sea el número de comunidades. */
export function createCommunityKeywordIndex(
  nodes: readonly GraphNode[],
): CommunityKeywordIndex {
  const termsByNode = new Map<string, ReadonlySet<string>>();
  const total = new Map<string, number>();
  for (const node of nodes) {
    const terms = new Set(tokenizeCommunityText(nodeText(node)));
    termsByNode.set(node.id, terms);
    for (const term of terms) {
      total.set(term, (total.get(term) ?? 0) + 1);
    }
  }
  return {
    distinctive(memberNodeIds, limit = 3) {
      const inside = new Map<string, number>();
      for (const id of memberNodeIds) {
        for (const term of termsByNode.get(id) ?? []) {
          inside.set(term, (inside.get(term) ?? 0) + 1);
        }
      }
      return [...inside.entries()]
        .map(([term, count]) => ({
          term,
          score: count / (1 + total.get(term)! - count),
        }))
        .sort(
          (left, right) =>
            right.score - left.score || compareIds(left.term, right.term),
        )
        .slice(0, limit)
        .map((entry) => entry.term);
    },
  };
}

export function nameFromKeywords(
  keywords: readonly string[],
  representativeLabels: readonly string[],
): string {
  const source = keywords.length > 0 ? keywords : representativeLabels;
  if (source.length === 0) {
    return 'Community';
  }
  return source
    .slice(0, 3)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
