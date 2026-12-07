/** El documento pide un @context remoto y no se ha autorizado descargarlo. */
export class RemoteJsonLdContextError extends Error {
  readonly url: string;

  constructor(url: string) {
    super(
      `JSON-LD remote context is disabled by default and was not loaded: ${url}`,
    );
    this.name = 'RemoteJsonLdContextError';
    this.url = url;
  }
}

export class JsonLdSerializationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JsonLdSerializationError';
  }
}
