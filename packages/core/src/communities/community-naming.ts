import {
  tryParseJsonFromModelText,
  type LlmProvider,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import { nameFromKeywords } from './community-keywords.js';

export type CommunityNamingOrigin = 'keywords' | 'llm' | 'manual';

export interface CommunityName {
  readonly label: string;
  readonly origin: CommunityNamingOrigin;
}

function parseLlmName(text: string): string | undefined {
  const parsed = tryParseJsonFromModelText(text);
  if (parsed !== undefined && typeof parsed === 'object' && parsed !== null) {
    const record = parsed as {
      readonly name?: unknown;
      readonly label?: unknown;
    };
    if (typeof record.name === 'string' && record.name.trim().length > 0) {
      return record.name.trim();
    }
    if (typeof record.label === 'string' && record.label.trim().length > 0) {
      return record.label.trim();
    }
  }
  const line = text
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .find((entry) => entry.length > 0);
  return line;
}

export async function resolveCommunityName(
  keywords: readonly string[],
  representativeLabels: readonly string[],
  options: {
    readonly naming: 'keywords' | 'llm';
    readonly llm: LlmProvider | undefined;
    readonly ctx: ProcessingContext;
    readonly memberLabels: readonly string[];
  },
): Promise<CommunityName> {
  const fallback = nameFromKeywords(keywords, representativeLabels);
  if (options.naming !== 'llm' || options.llm === undefined) {
    return { label: fallback, origin: 'keywords' };
  }
  try {
    const result = await options.llm.generate(
      {
        messages: [
          {
            role: 'system',
            content:
              'Name a graph community. Reply with JSON {"name": "..." } only.',
          },
          {
            role: 'user',
            content: JSON.stringify({
              keywords,
              members: options.memberLabels,
            }),
          },
        ],
      },
      options.ctx,
    );
    const parsed = parseLlmName(result.text);
    if (parsed !== undefined) {
      return { label: parsed, origin: 'llm' };
    }
  } catch {
    return { label: fallback, origin: 'keywords' };
  }
  return { label: fallback, origin: 'keywords' };
}
