import {
  isKnowledgeGraphError,
  KnowledgeGraphCancelledError,
  KnowledgeGraphTimeoutError,
  type ProviderContext,
  type ProviderKind,
} from '@caeher/knowledge-graph-contracts';

import { expect, format } from './expect.js';
import { KNOWN_CAPABILITIES } from './known-capabilities.js';
import { rule, skip, type ContractRule, type KindSpec } from './rule.js';

const SETTLE_LIMIT_MS = 5_000;

export function createTestProviderContext(): ProviderContext {
  const noop = (): void => undefined;
  return {
    logger: { debug: noop, info: noop, warn: noop, error: noop },
    events: { emit: noop },
    providers: {
      resolve(kind, name) {
        throw new Error(
          `The test context has no ${String(kind)} provider${name === undefined ? '' : ` "${name}"`}.`,
        );
      },
    },
  };
}

/** Falla si la operación sigue pendiente tras abandonarla. */
async function settles<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new Error(
              `the operation was still pending ${String(SETTLE_LIMIT_MS)} ms after its signal was aborted.`,
            ),
          );
        }, SETTLE_LIMIT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Obligaciones de cualquier provider, sea cual sea su categoría. */
export function commonRules<K extends ProviderKind>(
  kind: K,
  operation: KindSpec<K>['operation'],
): readonly ContractRule<K>[] {
  return [
    rule(
      'identity',
      'declara nombre, versión, categoría y ejecución',
      ({ provider }) => {
        expect(provider.kind, 'kind').toBe(kind);
        expect(typeof provider.name, 'typeof name').toBe('string');
        expect(provider.name.trim().length, 'name length').toBeGreaterThan(0);
        expect(typeof provider.version, 'typeof version').toBe('string');
        expect(provider.version.length, 'version length').toBeGreaterThan(0);
        expect(['local', 'remote'], 'execution').toContain(provider.execution);
      },
    ),
    rule(
      'capabilities',
      'declara capacidades conocidas y sin repetir',
      ({ provider }) => {
        const capabilities: readonly string[] = provider.capabilities;
        expect(Array.isArray(capabilities), 'capabilities is an array').toBe(
          true,
        );
        expect(new Set(capabilities).size, 'distinct capabilities').toBe(
          capabilities.length,
        );
        const known = KNOWN_CAPABILITIES[kind as string];
        for (const capability of known === undefined ? [] : capabilities) {
          expect(known, 'known capabilities').toContain(capability);
        }
      },
    ),
    rule(
      'lifecycle',
      'informa de su estado, trabaja y se puede liberar más de una vez',
      async (session) => {
        const { provider, workspaceA } = session;
        const context = createTestProviderContext();
        if (provider.healthCheck !== undefined) {
          const health = await provider.healthCheck(context);
          expect(typeof health.ok, 'typeof healthCheck().ok').toBe('boolean');
        }
        await operation?.(session, workspaceA);
        await provider.dispose?.(context);
        await provider.dispose?.(context);
      },
    ),
    rule(
      'cancellation',
      'rechaza con KnowledgeGraphCancelledError si la señal ya está abortada',
      async (session) => {
        if (operation === undefined) {
          skip('The category is synchronous.');
        }
        const ctx = { ...session.workspaceA, signal: AbortSignal.abort() };
        await expect(operation(session, ctx)).rejects.toBeInstanceOf(
          KnowledgeGraphCancelledError,
        );
      },
    ),
    rule(
      'timeout',
      'termina pronto si la señal se aborta a mitad, y solo falla por cancelación o tiempo',
      async (session) => {
        if (operation === undefined) {
          skip('The category is synchronous.');
        }
        // Una operación rápida puede acabar antes: también es válido.
        const ctx = { ...session.workspaceA, signal: AbortSignal.timeout(1) };
        try {
          await settles(operation(session, ctx));
        } catch (error) {
          if (!(
            error instanceof KnowledgeGraphCancelledError ||
            error instanceof KnowledgeGraphTimeoutError
          )) {
            throw new Error(
              `expected KnowledgeGraphCancelledError or KnowledgeGraphTimeoutError, received ${format(error)}`,
              { cause: error },
            );
          }
        }
      },
    ),
    rule(
      'concurrency',
      'admite operaciones simultáneas en espacios de trabajo distintos',
      async (session) => {
        if (operation === undefined) {
          skip('The category is synchronous.');
        }
        await Promise.all([
          operation(session, session.workspaceA),
          operation(session, session.workspaceB),
        ]);
      },
    ),
  ];
}

/** Los fallos previstos usan los errores de `contracts`, con su código. */
export async function expectContractError(
  operation: Promise<unknown>,
  label: string,
): Promise<void> {
  try {
    await operation;
  } catch (error) {
    if (!isKnowledgeGraphError(error)) {
      throw new Error(
        `${label}: expected a KnowledgeGraphError, received ${format(error)}`,
        { cause: error },
      );
    }
    return;
  }
  throw new Error(`${label}: expected a rejection, but it resolved.`);
}
