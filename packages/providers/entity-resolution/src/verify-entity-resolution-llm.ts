import type {
  LlmProvider,
  ProcessingContext,
} from '@knowledge-graph/contracts';

import type {
  EntityResolutionDecision,
  EntityResolutionScoredPair,
} from './entity-resolution-types.js';

export interface VerifyEntityResolutionLlmOptions {
  readonly llm: LlmProvider;
  readonly model?: string | undefined;
}

function parseLlmDecision(
  parsed: unknown,
): EntityResolutionDecision | undefined {
  if (typeof parsed !== 'object' || parsed === null) {
    return undefined;
  }
  const decision = (parsed as { readonly decision?: unknown }).decision;
  if (
    decision === 'merge' ||
    decision === 'review' ||
    decision === 'separate'
  ) {
    return decision;
  }
  return undefined;
}

/**
 * Verificación opcional con LLM para pares en zona dudosa.
 */
export async function verifyEntityResolutionWithLlm(
  scored: EntityResolutionScoredPair,
  options: VerifyEntityResolutionLlmOptions,
  ctx: ProcessingContext,
): Promise<EntityResolutionDecision> {
  if (options.llm.generateStructured === undefined) {
    return 'review';
  }

  const result = await options.llm.generateStructured(
    {
      messages: [
        {
          role: 'user',
          content: [
            'Decide si dos menciones deben fusionarse.',
            `A: "${scored.left.surface}" (${scored.left.type})`,
            `B: "${scored.right.surface}" (${scored.right.type})`,
            'Responde solo JSON: {"decision":"merge"|"review"|"separate"}.',
          ].join('\n'),
        },
      ],
      model: options.model,
      structuredOutput: {
        mode: 'instructions',
        instructions:
          'Objecto JSON con campo decision igual a merge, review o separate.',
      },
    },
    ctx,
  );

  return parseLlmDecision(result.parsed) ?? 'review';
}
