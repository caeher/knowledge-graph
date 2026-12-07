/** Identificador estable del protocolo HTTP de extracción. */
export const KGE_PROTOCOL_ID = 'knowledge-graph-extraction' as const;

/** Versión del protocolo que implementan los clientes de este paquete. */
export const KGE_PROTOCOL_VERSION = '1.0.0' as const;

/** Ruta del descriptor de capacidades (relativa a `baseUrl`). */
export const KGE_DESCRIPTOR_PATH = 'kge/v1/descriptor';

export const KGE_ENTITY_EXTRACT_PATH = 'kge/v1/entities/extract';
export const KGE_KEYWORD_EXTRACT_PATH = 'kge/v1/keywords/extract';
export const KGE_EMBEDDING_EMBED_PATH = 'kge/v1/embeddings/embed';
export const KGE_RELATIONSHIP_EXTRACT_PATH = 'kge/v1/relationships/extract';
export const KGE_COMMUNITY_DETECT_PATH = 'kge/v1/communities/detect';
export const KGE_ANALYTICS_RUN_PATH = 'kge/v1/analytics/run';

export const KGE_OPERATIONS = [
  'entities.extract',
  'keywords.extract',
  'embeddings.embed',
  'relationships.extract',
  'communities.detect',
  'analytics.run',
] as const;

export type KgeOperation = (typeof KGE_OPERATIONS)[number];
