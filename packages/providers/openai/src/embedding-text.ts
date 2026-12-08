import {
  KnowledgeGraphValidationError,
  type EmbeddingTextKind,
} from '@caeher/knowledge-graph-contracts';

/** Política ante textos que superan {@link PrepareEmbeddingTextOptions.maxCharacters}. */
export type EmbeddingTextLengthPolicy = 'fail' | 'truncate';

export interface PrepareEmbeddingTextOptions {
  readonly documentPrefix?: string | undefined;
  readonly queryPrefix?: string | undefined;
  readonly maxCharacters?: number | undefined;
  readonly lengthPolicy?: EmbeddingTextLengthPolicy | undefined;
}

export function applyEmbeddingKindPrefix(
  text: string,
  kind: EmbeddingTextKind,
  options: PrepareEmbeddingTextOptions,
): string {
  const prefix =
    kind === 'query'
      ? (options.queryPrefix ?? '')
      : (options.documentPrefix ?? '');
  return prefix.length > 0 ? `${prefix}${text}` : text;
}

export function enforceEmbeddingTextLength(
  text: string,
  options: PrepareEmbeddingTextOptions,
): string {
  const max = options.maxCharacters;
  if (max === undefined || text.length <= max) {
    return text;
  }
  const policy = options.lengthPolicy ?? 'fail';
  if (policy === 'truncate') {
    return text.slice(0, max);
  }
  throw new KnowledgeGraphValidationError([
    {
      path: 'embedding.text',
      reason: `Text length ${String(text.length)} exceeds maxCharacters (${String(max)}).`,
    },
  ]);
}

export function prepareEmbeddingText(
  text: string,
  kind: EmbeddingTextKind,
  options: PrepareEmbeddingTextOptions,
): string {
  return enforceEmbeddingTextLength(
    applyEmbeddingKindPrefix(text, kind, options),
    options,
  );
}
