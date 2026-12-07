import type { GraphNode } from '@knowledge-graph/graph-model';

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

export function tokenizeCommunityText(text: string): string[] {
  const normalized = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return normalized
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !STOPWORDS.has(token));
}

function nodeText(node: GraphNode): string {
  return [node.label, ...node.aliases, node.content ?? ''].join(' ');
}

function countTerms(nodes: readonly GraphNode[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const node of nodes) {
    const seen = new Set<string>();
    for (const token of tokenizeCommunityText(nodeText(node))) {
      if (seen.has(token)) {
        continue;
      }
      seen.add(token);
      counts.set(token, (counts.get(token) ?? 0) + 1);
    }
  }
  return counts;
}

export function distinctiveKeywords(
  memberNodes: readonly GraphNode[],
  otherNodes: readonly GraphNode[],
  limit = 3,
): readonly string[] {
  const inside = countTerms(memberNodes);
  const outside = countTerms(otherNodes);
  return [...inside.entries()]
    .map(([term, tf]) => ({
      term,
      score: tf / (1 + (outside.get(term) ?? 0)),
    }))
    .sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }
      return left.term.localeCompare(right.term);
    })
    .slice(0, limit)
    .map((entry) => entry.term);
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
