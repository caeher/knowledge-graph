import type {
  GraphIngestInput,
  GraphIngestSourceInput,
  GraphInlineDocumentInput,
  IngestDocumentInput,
} from './source-types.js';

export function isGraphIngestSourceInput(
  input: GraphIngestInput,
): input is GraphIngestSourceInput {
  return (
    typeof input === 'object' &&
    input !== null &&
    !Array.isArray(input) &&
    !(Symbol.asyncIterator in input) &&
    !(Symbol.iterator in input) &&
    'source' in input &&
    typeof (input as GraphIngestSourceInput).source === 'string'
  );
}

export function isGraphInlineDocumentInput(
  input: unknown,
): input is GraphInlineDocumentInput {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return false;
  }
  if (!('id' in input) || !('type' in input) || !('content' in input)) {
    return false;
  }
  const candidate = input as GraphInlineDocumentInput;
  return (
    typeof candidate.id === 'string' &&
    candidate.id.length > 0 &&
    typeof candidate.type === 'string' &&
    candidate.type.length > 0 &&
    typeof candidate.content === 'string'
  );
}

export function isIngestDocumentInput(
  input: unknown,
): input is IngestDocumentInput {
  if (typeof input !== 'object' || input === null) {
    return false;
  }
  if (!('content' in input) || !('origin' in input)) {
    return false;
  }
  const candidate = input as IngestDocumentInput;
  return (
    typeof candidate.content === 'string' &&
    typeof candidate.origin === 'object' &&
    candidate.origin !== null &&
    typeof candidate.origin.uri === 'string'
  );
}

export function isAsyncIterableIngestDocuments(
  input: GraphIngestInput,
): input is AsyncIterable<IngestDocumentInput> | Iterable<IngestDocumentInput> {
  return (
    typeof input === 'object' &&
    input !== null &&
    (Symbol.asyncIterator in input || Symbol.iterator in input) &&
    !Array.isArray(input)
  );
}
