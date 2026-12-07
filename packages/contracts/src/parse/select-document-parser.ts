import type { DocumentParserProvider } from './document-parser-provider.js';
import type {
  ParseDocumentInput,
  ParseDocumentOptions,
} from './parse-types.js';

function normalizeMimeType(mimeType: string | undefined): string | undefined {
  if (mimeType === undefined) {
    return undefined;
  }
  const base = mimeType.split(';', 1)[0]?.trim().toLowerCase();
  return base === '' ? undefined : base;
}

function normalizeExtension(
  fileExtension: string | undefined,
): string | undefined {
  if (fileExtension === undefined) {
    return undefined;
  }
  const trimmed = fileExtension.trim().toLowerCase();
  if (trimmed === '') {
    return undefined;
  }
  return trimmed.startsWith('.') ? trimmed.slice(1) : trimmed;
}

function extensionFromOrigin(input: ParseDocumentInput): string | undefined {
  const relative =
    input.origin?.relativePath ??
    (input.origin?.uri.startsWith('file:')
      ? input.origin.uri.replace(/^file:\/\//, '')
      : undefined);
  if (relative === undefined) {
    return undefined;
  }
  const lastDot = relative.lastIndexOf('.');
  if (lastDot < 0 || lastDot === relative.length - 1) {
    return undefined;
  }
  return relative.slice(lastDot + 1).toLowerCase();
}

function providerMatchesMime(
  provider: DocumentParserProvider,
  mimeType: string | undefined,
): boolean {
  const normalized = normalizeMimeType(mimeType);
  if (normalized === undefined || provider.supportedMimeTypes === undefined) {
    return false;
  }
  return provider.supportedMimeTypes.some(
    (candidate) => normalizeMimeType(candidate) === normalized,
  );
}

function providerMatchesExtension(
  provider: DocumentParserProvider,
  extension: string | undefined,
): boolean {
  const normalized = normalizeExtension(extension);
  if (normalized === undefined || provider.supportedExtensions === undefined) {
    return false;
  }
  return provider.supportedExtensions.some(
    (candidate) => normalizeExtension(candidate) === normalized,
  );
}

/**
 * Elige un {@link DocumentParserProvider} por nombre explícito, MIME o extensión.
 * El orden de preferencia es: `options.parser` → `input.mimeType` → extensión
 * (`input.fileExtension` o derivada del origen).
 */
export function selectDocumentParser(
  providers: readonly DocumentParserProvider[],
  input: ParseDocumentInput,
  options?: ParseDocumentOptions | undefined,
): DocumentParserProvider | undefined {
  const explicit = options?.parser?.trim();
  if (explicit !== undefined && explicit !== '') {
    const match = providers.find((provider) => provider.name === explicit);
    if (match !== undefined && match.canParse(input)) {
      return match;
    }
    return undefined;
  }

  const mimeMatch = providers.find(
    (provider) =>
      providerMatchesMime(provider, input.mimeType) && provider.canParse(input),
  );
  if (mimeMatch !== undefined) {
    return mimeMatch;
  }

  const extension =
    normalizeExtension(input.fileExtension) ?? extensionFromOrigin(input);
  const extensionMatch = providers.find(
    (provider) =>
      providerMatchesExtension(provider, extension) && provider.canParse(input),
  );
  if (extensionMatch !== undefined) {
    return extensionMatch;
  }

  return providers.find((provider) => provider.canParse(input));
}
