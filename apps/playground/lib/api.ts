import type {
  ApiProblem,
  IngestEvent,
  UploadedDocument,
} from '@/lib/api-types';

export class ApiError extends Error {
  constructor(readonly problem: ApiProblem) {
    super(problem.title);
    this.name = 'ApiError';
  }
}

export function toProblem(error: unknown): ApiProblem {
  return error instanceof ApiError
    ? error.problem
    : {
        title: 'No se pudo contactar con el servidor',
        detail: error instanceof Error ? error.message : String(error),
        hint: 'Compruebe que el playground sigue en marcha.',
      };
}

async function assertOk(response: Response): Promise<Response> {
  if (response.ok) {
    return response;
  }
  const body = (await response.json().catch(() => null)) as {
    problem?: ApiProblem;
  } | null;
  throw new ApiError(
    body?.problem ?? {
      title: 'El servidor respondió con un error',
      detail: `Código ${String(response.status)}.`,
    },
  );
}

export async function getJson<T>(path: string): Promise<T> {
  return (await (await assertOk(await fetch(path))).json()) as T;
}

export async function send(
  method: 'POST' | 'DELETE',
  path: string,
  body?: object,
): Promise<Response> {
  return assertOk(
    await fetch(path, {
      method,
      ...(body === undefined
        ? {}
        : {
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          }),
    }),
  );
}

export async function ingest(
  body: { sample: true } | { documents: readonly UploadedDocument[] },
  onEvent: (event: IngestEvent) => void,
): Promise<void> {
  const response = await send('POST', '/api/ingest', body);
  const reader = response
    .body!.pipeThrough(new TextDecoderStream())
    .getReader();
  let pending = '';
  for (;;) {
    const { done, value } = await reader.read();
    const lines = (pending + (value ?? '')).split('\n');
    pending = lines.pop() ?? '';
    for (const line of lines) {
      const event = JSON.parse(line) as IngestEvent;
      if (event.type === 'error') {
        throw new ApiError(event.problem);
      }
      onEvent(event);
    }
    if (done) {
      return;
    }
  }
}
