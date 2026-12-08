import type { ProviderKind } from '@caeher/knowledge-graph-contracts';

import { commonRules, createTestProviderContext } from './common-rules.js';
import { cacheSpec } from './kinds/cache.js';
import { embeddingSpec } from './kinds/embedding.js';
import { graphStorageSpec } from './kinds/graph-storage.js';
import {
  analyticsSpec,
  communitySpec,
  entityResolutionSpec,
  serializationSpec,
  similaritySpec,
  sourceSpec,
} from './kinds/graph.js';
import { layoutSpec } from './kinds/layout.js';
import { llmSpec } from './kinds/llm.js';
import { retrievalSpec } from './kinds/retrieval.js';
import {
  chunkingSpec,
  codeParserSpec,
  entitySpec,
  keywordSpec,
  parserSpec,
  relationshipSpec,
} from './kinds/text.js';
import { vectorStorageSpec } from './kinds/vector-storage.js';
import { createTestProcessingContext } from './processing-context.js';
import {
  SkippedRule,
  type ContractRule,
  type KindSpec,
  type RuleSession,
} from './rule.js';
import type {
  OptionsArgument,
  ProviderFactory,
  ProviderTestOptions,
} from './types.js';

const SPECS: { readonly [K in ProviderKind]: KindSpec<K> } = {
  analytics: analyticsSpec,
  cache: cacheSpec,
  chunking: chunkingSpec,
  community: communitySpec,
  'code-parser': codeParserSpec,
  embedding: embeddingSpec,
  entity: entitySpec,
  'entity-resolution': entityResolutionSpec,
  'graph-storage': graphStorageSpec,
  keyword: keywordSpec,
  layout: layoutSpec,
  llm: llmSpec,
  parser: parserSpec,
  relationship: relationshipSpec,
  retrieval: retrievalSpec,
  serialization: serializationSpec,
  similarity: similaritySpec,
  source: sourceSpec,
  'vector-storage': vectorStorageSpec,
};

/** Un provider incumple una regla concreta de su contrato. */
export class ContractViolationError extends Error {
  override readonly name = 'ContractViolationError';

  constructor(
    readonly kind: ProviderKind,
    readonly rule: string,
    readonly requirement: string,
    cause: unknown,
  ) {
    super(
      `[${String(kind)}/${rule}] ${requirement}: ${cause instanceof Error ? cause.message : String(cause)}`,
      { cause },
    );
  }
}

export interface ContractRuleInfo {
  readonly id: string;
  readonly title: string;
}

/** Categorías con reglas propias; el resto solo comprueba las comunes. */
function rulesOf<K extends ProviderKind>(kind: K): readonly ContractRule<K>[] {
  const spec = SPECS[kind] as KindSpec<K> | undefined;
  return [...commonRules(kind, spec?.operation), ...(spec?.rules ?? [])];
}

/** Reglas que se comprueban en una categoría. */
export function listContractRules(
  kind: ProviderKind,
): readonly ContractRuleInfo[] {
  return rulesOf(kind).map(({ id, title }) => ({ id, title }));
}

/** Devuelve el motivo si la regla no se aplica. */
async function runRule<K extends ProviderKind>(
  kind: K,
  rule: ContractRule<K>,
  factory: ProviderFactory<K>,
  options: ProviderTestOptions<K>,
): Promise<string | undefined> {
  const reason = options.skip?.[rule.id];
  if (reason !== undefined) {
    return reason;
  }
  const createContext = options.createContext ?? createTestProcessingContext;
  const provider = await factory();
  const session: RuleSession<K> = {
    provider,
    workspaceA: createContext(`ws-a-${crypto.randomUUID()}`),
    workspaceB: createContext(`ws-b-${crypto.randomUUID()}`),
    options,
  };
  try {
    await provider.initialize?.(createTestProviderContext());
    await rule.check(session);
    return undefined;
  } catch (error) {
    if (error instanceof SkippedRule) {
      return error.message;
    }
    throw new ContractViolationError(kind, rule.id, rule.title, error);
  } finally {
    // Un fallo al liberar lo detecta la regla `lifecycle`; aquí ocultaría el de esta.
    await Promise.resolve()
      .then(() => provider.dispose?.(createTestProviderContext()))
      .catch(() => undefined);
    await options.cleanup?.(provider);
  }
}

export interface ContractRuleResult extends ContractRuleInfo {
  readonly status: 'passed' | 'failed' | 'skipped';
  /** Motivo por el que no se comprobó. */
  readonly reason?: string | undefined;
  readonly error?: Error | undefined;
}

export interface ProviderReport {
  readonly kind: ProviderKind;
  readonly ok: boolean;
  readonly results: readonly ContractRuleResult[];
}

/** Comprueba un provider sin ejecutor de pruebas y devuelve el resultado de cada regla. */
export async function checkProvider<K extends ProviderKind>(
  kind: K,
  factory: ProviderFactory<K>,
  ...[options]: OptionsArgument<K>
): Promise<ProviderReport> {
  const results: ContractRuleResult[] = [];
  for (const rule of rulesOf(kind)) {
    const { id, title } = rule;
    try {
      const reason = await runRule(
        kind,
        rule,
        factory,
        (options ?? {}) as ProviderTestOptions<K>,
      );
      results.push(
        reason === undefined
          ? { id, title, status: 'passed' }
          : { id, title, status: 'skipped', reason },
      );
    } catch (error) {
      results.push({
        id,
        title,
        status: 'failed',
        error: error instanceof Error ? error : new Error(String(error)),
      });
    }
  }
  return {
    kind,
    ok: results.every(({ status }) => status !== 'failed'),
    results,
  };
}

/** Lo que necesita el kit de Vitest, Jest, Mocha, `node:test` o cualquier otro ejecutor. */
export interface TestRunner {
  readonly describe: (name: string, define: () => void) => unknown;
  readonly it: (name: string, run: () => Promise<void>) => unknown;
}

function globalRunner(): TestRunner {
  const { describe, it } = globalThis as Partial<TestRunner>;
  if (typeof describe !== 'function' || typeof it !== 'function') {
    throw new Error(
      'testProvider() found no global describe() and it(). Pass { runner: { describe, it } } or import it from "@caeher/knowledge-graph-testing/vitest".',
    );
  }
  return { describe, it };
}

/** Registra una prueba por cada regla del contrato de la categoría. */
export function testProvider<K extends ProviderKind>(
  kind: K,
  factory: ProviderFactory<K>,
  ...[options]: OptionsArgument<K, { readonly runner?: TestRunner | undefined }>
): void {
  const { describe, it } = options?.runner ?? globalRunner();
  describe(options?.name ?? `${String(kind)} provider`, () => {
    for (const rule of rulesOf(kind)) {
      it(`${rule.id}: ${rule.title}`, async () => {
        await runRule(
          kind,
          rule,
          factory,
          (options ?? {}) as ProviderTestOptions<K>,
        );
      });
    }
  });
}
