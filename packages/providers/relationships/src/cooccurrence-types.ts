import type { ExtractRelationshipsInput } from '@caeher/knowledge-graph-contracts';

import type { CooccurrenceCorpus } from './cooccurrence-corpus.js';

export type CooccurrenceScope = 'window' | 'sentence' | 'chunk' | 'document';

export interface CooccurrenceOptions {
  readonly scope?: CooccurrenceScope | undefined;
  /** Tamaño de la ventana en tokens; solo aplica a ``scope: 'window'``. */
  readonly windowTokens?: number | undefined;
  readonly minFrequency?: number | undefined;
  /** Máximo de pares evaluados por fragmento (acota C(n, 2)). */
  readonly maxPairsPerFragment?: number | undefined;
  readonly minNpmi?: number | undefined;
  readonly registerInCorpus?: boolean | undefined;
}

export interface ExtractCooccurrenceParams {
  readonly input: ExtractRelationshipsInput;
  readonly corpus: CooccurrenceCorpus;
  readonly providerName: string;
  readonly options?: CooccurrenceOptions | undefined;
  readonly allowedTypes?: readonly string[] | undefined;
}
