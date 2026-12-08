import type {
  EntityExtractionMethod,
  EntityExtractionType,
} from '@caeher/knowledge-graph-contracts';

import type { KGE_PROTOCOL_ID, KgeOperation } from './constants.js';

/** Descriptor publicado por el servicio remoto. */
export interface KgeDescriptor {
  readonly protocol: typeof KGE_PROTOCOL_ID;
  readonly protocolVersion: string;
  readonly serviceVersion: string;
  readonly operations: readonly KgeOperation[];
  readonly entity?: KgeEntityCapabilities | undefined;
  readonly keyword?: KgeKeywordCapabilities | undefined;
  readonly embedding?: KgeEmbeddingCapabilities | undefined;
}

export interface KgeEntityCapabilities {
  readonly methods: readonly EntityExtractionMethod[];
  readonly allowedTypes: readonly EntityExtractionType[];
}

export interface KgeKeywordCapabilities {
  readonly methods: readonly ('tf-idf' | 'yake')[];
  readonly maxKeywords?: number | undefined;
}

export interface KgeEmbeddingCapabilities {
  readonly model: string;
  readonly dimensions: number;
  readonly normalization: 'none' | 'l2';
  readonly maxBatchSize?: number | undefined;
}

export interface KgeEntityExtractRequest {
  readonly documentId: string;
  readonly chunkId: string;
  readonly text: string;
  readonly chunkRange: { readonly start: number; readonly end: number };
  readonly schema?: { readonly allowedTypes: readonly EntityExtractionType[] };
  readonly model?: string | undefined;
}

export interface KgeEntityMentionWire {
  readonly text: string;
  readonly type: EntityExtractionType;
  readonly confidence: number;
  readonly range: { readonly start: number; readonly end: number };
  readonly method: EntityExtractionMethod;
  readonly canonical?: string | undefined;
}

export interface KgeEntityExtractResponse {
  readonly documentId: string;
  readonly chunkId: string;
  readonly mentions: readonly KgeEntityMentionWire[];
}

export interface KgeKeywordExtractRequest {
  readonly documentId: string;
  readonly source: string;
  readonly language?: string | undefined;
  readonly model?: string | undefined;
  readonly options?: KgeKeywordOptionsWire | undefined;
}

export interface KgeKeywordOptionsWire {
  readonly maxKeywords?: number | undefined;
  readonly minScore?: number | undefined;
  readonly minTermLength?: number | undefined;
  readonly maxTermLength?: number | undefined;
  readonly maxNgram?: number | undefined;
  readonly minFrequency?: number | undefined;
  readonly additionalStopwords?: readonly string[] | undefined;
  readonly method?: 'tf-idf' | 'yake' | undefined;
}

export interface KgeKeywordAppearanceWire {
  readonly surface: string;
  readonly range: { readonly start: number; readonly end: number };
}

export interface KgeKeywordWire {
  readonly canonical: string;
  readonly score: number;
  readonly method: 'tf-idf' | 'yake';
  readonly appearances: readonly KgeKeywordAppearanceWire[];
}

export interface KgeKeywordExtractResponse {
  readonly documentId: string;
  readonly language: string;
  readonly method: 'tf-idf' | 'yake';
  readonly keywords: readonly KgeKeywordWire[];
}

export interface KgeEmbeddingItemWire {
  readonly text: string;
  readonly kind: 'document' | 'query';
}

export interface KgeEmbeddingEmbedRequest {
  readonly items: readonly KgeEmbeddingItemWire[];
  readonly model?: string | undefined;
}

export interface KgeEmbeddingEmbedResponse {
  readonly model: string;
  readonly vectors: readonly (readonly number[])[];
}

export interface KgeErrorBody {
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly fields?: readonly {
      readonly path: string;
      readonly reason: string;
    }[];
  };
}
