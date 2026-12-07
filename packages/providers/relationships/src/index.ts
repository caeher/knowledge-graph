export { NoteCatalog } from './note-catalog.js';
export type {
  AmbiguousNoteLink,
  MatchedNoteLink,
  NoteCatalogEntry,
  NoteCatalogRegistration,
  NoteLinkResolution,
  NoteSectionRecord,
} from './note-catalog.js';
export {
  headingSlug,
  isExternalLinkTarget,
  normalizeNotePath,
  noteBasename,
} from './note-path.js';
export { extractStructuralRelationships } from './extract-structural-relationships.js';
export type {
  ExtractStructuralRelationshipsParams,
  StructuralExtractionResult,
} from './structural-types.js';
export {
  createStructuralRelationshipProvider,
  type StructuralRelationshipProvider,
  type StructuralRelationshipProviderOptions,
} from './create-structural-relationship-provider.js';
export {
  createCompositeRelationshipProvider,
  type CompositeRelationshipProviderOptions,
} from './create-composite-relationship-provider.js';
export {
  createRelationshipProvider,
  type CreateRelationshipProviderOptions,
} from './create-relationship-provider.js';
