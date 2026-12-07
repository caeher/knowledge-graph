export { KgeHttpClient } from './kge-http-client.js';
export type { KgeHttpClientOptions } from './kge-http-client.js';
export type { KgeTransportOptions } from './kge-transport-options.js';
export {
  KGE_PROTOCOL_ID,
  KGE_PROTOCOL_VERSION,
  KGE_OPERATIONS,
  type KgeOperation,
} from './protocol/constants.js';
export type { KgeDescriptor } from './protocol/types.js';
export { assertCompatibleProtocolVersion } from './protocol/semver.js';
export { createSpacyEntityProvider } from './create-spacy-entity-provider.js';
export type { SpacyEntityProviderOptions } from './create-spacy-entity-provider.js';
export { createKeyBERTKeywordProvider } from './create-keybert-keyword-provider.js';
export type { KeyBERTKeywordProviderOptions } from './create-keybert-keyword-provider.js';
export { createSentenceTransformerEmbeddingProvider } from './create-sentence-transformer-embedding-provider.js';
export type { SentenceTransformerEmbeddingProviderOptions } from './create-sentence-transformer-embedding-provider.js';
export { startKgeReferenceServer } from './reference-server.js';
export type {
  KgeReferenceServer,
  KgeReferenceServerOptions,
} from './reference-server.js';
