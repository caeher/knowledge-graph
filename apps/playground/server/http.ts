import 'server-only';

import { KnowledgeGraphValidationError } from '@caeher/knowledge-graph-contracts';

import type { ApiProblem } from '@/lib/api-types';

import { explainError } from './explain-error';

const STATUS: Record<string, number> = {
  validation: 400,
  configuration: 400,
  not_found: 404,
  conflict: 409,
  unsupported_capability: 422,
  timeout: 504,
  provider: 502,
};

export function problemResponse(problem: ApiProblem, status = 500): Response {
  return Response.json({ problem }, { status });
}

/**
 * Otra página abierta en el mismo navegador no puede modificar el grafo: solo se aceptan
 * peticiones de la propia aplicación.
 */
function isForeign(request: Request): boolean {
  const origin = request.headers.get('origin');
  return (
    request.method !== 'GET' &&
    origin !== null &&
    new URL(origin).host !== request.headers.get('host')
  );
}

export function handle(
  run: (request: Request) => Promise<Response>,
): (request: Request) => Promise<Response> {
  return async (request) => {
    if (isForeign(request)) {
      return problemResponse(
        {
          title: 'Petición rechazada',
          detail: 'Solo se aceptan cambios desde el playground.',
        },
        403,
      );
    }
    try {
      return await run(request);
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      return problemResponse(
        explainError(error),
        typeof code === 'string' ? (STATUS[code] ?? 500) : 500,
      );
    }
  };
}

const invalid = (path: string, reason: string): never => {
  throw new KnowledgeGraphValidationError([{ path, reason }]);
};

export async function readJson(
  request: Request,
): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return invalid('body', 'Se esperaba JSON.');
  }
  return body !== null && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : invalid('body', 'Se esperaba un objeto.');
}

export function text(
  body: Record<string, unknown>,
  field: string,
  fallback?: string,
): string {
  const value = body[field] ?? fallback;
  if (typeof value !== 'string') {
    return invalid(field, 'Se esperaba texto.');
  }
  const trimmed = value.trim();
  return trimmed === '' && fallback === undefined
    ? invalid(field, 'No puede estar vacío.')
    : trimmed;
}

export function queryParam(request: Request, name: string): string {
  return (
    new URL(request.url).searchParams.get(name) ??
    invalid(name, 'Falta este parámetro.')
  );
}
