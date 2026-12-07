export class RdfSerializationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RdfSerializationError';
  }
}
