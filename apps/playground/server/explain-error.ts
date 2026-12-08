import { KnowledgeGraphError } from '@caeher/knowledge-graph-contracts';

import type { ApiProblem } from '@/lib/api-types';

const CONNECTION =
  /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ECONNRESET|fetch failed|connect/i;

function messages(error: unknown): string[] {
  const found: string[] = [];
  for (
    let current = error, depth = 0;
    current instanceof Error && depth < 5;
    current = current.cause, depth += 1
  ) {
    found.push(current.message);
    if (current instanceof AggregateError) {
      found.push(...(current.errors as unknown[]).flatMap(messages));
    }
  }
  return found;
}

function statusOf(error: unknown): number | undefined {
  for (
    let current = error, depth = 0;
    current instanceof Error && depth < 5;
    current = current.cause, depth += 1
  ) {
    if (current instanceof KnowledgeGraphError) {
      const status =
        current.context?.['status'] ?? current.context?.['statusCode'];
      if (typeof status === 'number') {
        return status;
      }
    }
  }
  return undefined;
}

/** Oculta credenciales de URLs como `postgres://usuario:clave@servidor`. */
export function hideCredentials(text: string): string {
  return text.replace(/(\w+:\/\/)[^\s/@]+@/g, '$1***@');
}

const firstLine = (text: string): string => text.split('\n', 1)[0]!;

/** Convierte un fallo de la librería en una explicación con un siguiente paso. */
export function explainError(error: unknown): ApiProblem {
  const all = messages(error);
  const detail = hideCredentials(
    firstLine(all[0] ?? 'Error desconocido del servidor.'),
  );
  const status = statusOf(error);
  if (status === 401 || status === 403) {
    return {
      title: 'El servicio rechazó la clave',
      detail,
      hint: 'Revise la clave en el archivo .env.local del servidor y reinícielo.',
    };
  }
  if (status === 404) {
    return {
      title: 'El servicio no encuentra lo que se pidió',
      detail,
      hint: 'Compruebe el nombre del modelo. Con Ollama, descárguelo antes con «ollama pull».',
    };
  }
  if (status === 429) {
    return {
      title: 'El servicio ha limitado las peticiones',
      detail,
      hint: 'Espere un momento o revise la cuota de su cuenta.',
    };
  }
  if (all.some((message) => CONNECTION.test(message))) {
    return {
      title: 'No se pudo conectar con el servicio',
      detail,
      hint: 'Compruebe que está en marcha y que la dirección configurada en el servidor es correcta.',
    };
  }
  if (!(error instanceof KnowledgeGraphError)) {
    return { title: 'Algo ha fallado', detail };
  }
  switch (error.code) {
    case 'validation': {
      const issues = error.toJSON().issues ?? [];
      return {
        title: 'Los datos no son válidos',
        detail:
          issues.length === 0
            ? detail
            : issues
                .slice(0, 3)
                .map(
                  (issue) =>
                    `${String(issue['path'])}: ${String(issue['reason'])}`,
                )
                .join(' · '),
        hint: 'Corrija los campos indicados y vuelva a intentarlo.',
      };
    }
    case 'configuration':
      return {
        title: 'La configuración no es válida',
        detail,
        hint: 'Elija otra opción en «Configuración» o complete las variables del servidor.',
      };
    case 'timeout':
      return {
        title: 'El servicio tardó demasiado',
        detail,
        hint: 'Inténtelo de nuevo con menos documentos o compruebe la carga del servicio.',
      };
    case 'cancelled':
      return { title: 'Operación cancelada', detail };
    case 'unsupported_capability':
      return {
        title: 'La opción elegida no admite esta operación',
        detail,
        hint: 'Elija en «Configuración» un provider que la admita.',
      };
    case 'conflict':
      return {
        title: 'Hay un conflicto con los datos existentes',
        detail,
        hint: 'Use otro identificador o importe combinando los datos.',
      };
    case 'not_found':
      return {
        title: 'No se encontró el elemento',
        detail,
        hint: 'Puede que ya se haya eliminado. Actualice el grafo.',
      };
    case 'provider':
      return {
        title: 'Un provider ha fallado',
        detail,
        ...(error.retryable
          ? { hint: 'Puede ser temporal: reinténtelo.' }
          : {}),
      };
    default: {
      const _exhaustive: never = error.code;
      return _exhaustive;
    }
  }
}
