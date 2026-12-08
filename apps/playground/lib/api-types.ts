import type {
  GraphEdge,
  GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';

/** Error listo para mostrar: qué ha pasado y qué puede hacer la persona. */
export interface ApiProblem {
  readonly title: string;
  readonly detail: string;
  readonly hint?: string;
}

export interface PlaygroundConfig {
  readonly graphStorage: string;
  readonly vectorStorage: string;
  readonly llm: string;
  readonly llmModel: string;
  readonly embedding: string;
}

export interface CatalogOption {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  /** Variables de entorno que faltan en el servidor. Nunca incluye sus valores. */
  readonly missing: readonly string[];
  readonly defaultModel?: string;
}

export type CatalogSection =
  'graphStorage' | 'vectorStorage' | 'llm' | 'embedding';

export interface ConfigResponse {
  readonly config: PlaygroundConfig;
  readonly catalog: Readonly<Record<CatalogSection, readonly CatalogOption[]>>;
}

export interface HealthEntry {
  readonly kind: string;
  readonly name: string;
  readonly ok: boolean;
  readonly problem?: ApiProblem;
}

export interface HealthResponse {
  readonly ok: boolean;
  readonly entries: readonly HealthEntry[];
}

export interface GraphResponse {
  readonly snapshot: GraphSnapshot;
}

export interface UploadedDocument {
  readonly name: string;
  readonly mimeType: string;
  readonly content: string;
  /** `binary` para PDF y DOCX: un carácter por byte. */
  readonly encoding?: 'binary';
}

/** Cada línea de la respuesta de `/api/ingest`. */
export type IngestEvent =
  | {
      readonly type: 'progress';
      readonly stage: string;
      readonly done: number;
      readonly failed: number;
    }
  | { readonly type: 'warning'; readonly problem: ApiProblem }
  | {
      readonly type: 'done';
      readonly documents: number;
      readonly unchanged: number;
    }
  | { readonly type: 'error'; readonly problem: ApiProblem };

export interface EdgeEvidence {
  readonly origin: string;
  readonly provider?: string;
  readonly method?: string;
  readonly confidence?: number;
  readonly documentId?: string;
  readonly documentLabel?: string;
  readonly quote?: string;
}

export interface NodeDetails {
  readonly edges: readonly {
    readonly edge: GraphEdge;
    readonly evidence: readonly EdgeEvidence[];
  }[];
  readonly documents: readonly {
    readonly id: string;
    readonly label: string;
  }[];
  readonly backlinks: readonly {
    readonly sourceId: string;
    readonly sourceLabel: string;
    readonly fragment: string;
  }[];
}

export interface SearchResponse {
  readonly results: readonly {
    readonly nodeId: string;
    readonly label: string;
    readonly excerpt: string;
  }[];
}
