export type InteractionQueryStatus = 'idle' | 'loading' | 'success' | 'error';

export interface InteractionQueryResult<T> {
  readonly data: T | undefined;
  readonly error: unknown;
  readonly status: InteractionQueryStatus;
}

export const IDLE_QUERY_RESULT: InteractionQueryResult<never> = {
  data: undefined,
  error: undefined,
  status: 'idle',
};

export function isQueryPending(status: InteractionQueryStatus): boolean {
  switch (status) {
    case 'idle':
      return false;
    case 'loading':
      return true;
    case 'success':
      return false;
    case 'error':
      return false;
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}
