export class GraphsonSerializationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GraphsonSerializationError';
  }
}
