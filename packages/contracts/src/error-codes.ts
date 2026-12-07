export type KnowledgeGraphErrorCode =
  | 'validation'
  | 'configuration'
  | 'provider'
  | 'timeout'
  | 'cancelled'
  | 'unsupported_capability'
  | 'conflict'
  | 'not_found';

export function defaultRetryableForCode(
  code: KnowledgeGraphErrorCode,
): boolean {
  switch (code) {
    case 'validation':
    case 'configuration':
    case 'cancelled':
    case 'unsupported_capability':
    case 'conflict':
    case 'not_found':
      return false;
    case 'provider':
    case 'timeout':
      return true;
    default: {
      const _exhaustive: never = code;
      return _exhaustive;
    }
  }
}
