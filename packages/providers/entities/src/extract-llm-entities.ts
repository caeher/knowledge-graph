import {
  createDelimitedDocumentPromptTemplate,
  isEntityExtractionType,
  renderDelimitedDocumentMessages,
  type DelimitedDocumentPromptTemplate,
  type EntityExtractionSchema,
  type EntityExtractionType,
  type EntityMention,
  type ExtractEntitiesInput,
  type LlmInvocationBudgetTracker,
  type LlmProvider,
  type ProcessingContext,
  type StandardSchema,
} from '@knowledge-graph/contracts';
import {
  createProviderExecutor,
  invokeStructuredLlm,
  type ProviderExecutor,
} from '@knowledge-graph/core';

import { parseEntityType } from './extract-dictionary-entities.js';

interface LlmEntityCandidate {
  readonly name: string;
  readonly type: string;
  readonly quote: string;
}

interface LlmEntityPayload {
  readonly entities: readonly LlmEntityCandidate[];
}

function llmEntityPayloadSchema(): StandardSchema<unknown, LlmEntityPayload> {
  return {
    '~standard': {
      version: 1,
      vendor: 'knowledge-graph-entity',
      validate(value: unknown) {
        if (typeof value !== 'object' || value === null) {
          return { issues: [{ path: [], message: 'Expected object' }] };
        }
        const entities = (value as LlmEntityPayload).entities;
        if (!Array.isArray(entities)) {
          return {
            issues: [{ path: ['entities'], message: 'Expected array' }],
          };
        }
        return { value: value as LlmEntityPayload };
      },
    },
  };
}

function findQuoteRange(
  text: string,
  quote: string,
): { readonly start: number; readonly end: number } | undefined {
  if (quote.length === 0) {
    return undefined;
  }
  const direct = text.indexOf(quote);
  if (direct >= 0) {
    return { start: direct, end: direct + quote.length };
  }
  const normalizedText = text.replace(/\s+/gu, ' ');
  const normalizedQuote = quote.replace(/\s+/gu, ' ').trim();
  const normalizedIndex = normalizedText.indexOf(normalizedQuote);
  if (normalizedIndex < 0) {
    return undefined;
  }
  return locateNormalizedSubstring(text, normalizedQuote);
}

/**
 * Mapea un índice en texto con espacios colapsados a un rango en el original.
 */
function locateNormalizedSubstring(
  text: string,
  normalizedNeedle: string,
): { readonly start: number; readonly end: number } | undefined {
  let normIndex = 0;
  let matchStart = -1;
  let matchEnd = -1;
  let index = 0;
  let inSpace = false;

  while (index < text.length && normIndex <= normalizedNeedle.length) {
    const char = text[index] ?? '';
    const isSpace = /\s/u.test(char);
    if (isSpace) {
      if (!inSpace && normIndex > 0 && normIndex < normalizedNeedle.length) {
        if (normalizedNeedle[normIndex] === ' ') {
          normIndex += 1;
        }
      }
      if (!inSpace) {
        inSpace = true;
        if (normIndex === 0 && normalizedNeedle[0] === ' ') {
          normIndex = 1;
        }
      }
      index += 1;
      continue;
    }
    inSpace = false;
    if (normIndex === 0 && matchStart < 0) {
      if (char === normalizedNeedle[0]) {
        matchStart = index;
        normIndex = 1;
      }
    } else if (matchStart >= 0) {
      if (char === normalizedNeedle[normIndex]) {
        normIndex += 1;
      } else {
        matchStart = -1;
        normIndex = 0;
        continue;
      }
    }
    if (matchStart >= 0 && normIndex === normalizedNeedle.length) {
      matchEnd = index + 1;
      break;
    }
    index += 1;
  }

  if (matchStart >= 0 && matchEnd > matchStart) {
    return { start: matchStart, end: matchEnd };
  }
  return undefined;
}

export const DEFAULT_LLM_ENTITY_PROMPT: DelimitedDocumentPromptTemplate =
  createDelimitedDocumentPromptTemplate({
    id: 'entity-extract',
    version: '1',
    systemInstructions:
      'Extract entities from the document. Return JSON {"entities":[{"name":"string","type":"person|organization|location|technology|concept","quote":"verbatim substring"}]}. ' +
      'Each quote MUST appear exactly in the document. Only use the listed types.',
  });

export interface ExtractLlmEntitiesParams {
  readonly input: ExtractEntitiesInput;
  readonly llm: LlmProvider;
  readonly executor?: ProviderExecutor | undefined;
  readonly ctx: ProcessingContext;
  readonly providerName: string;
  readonly schema?: EntityExtractionSchema | undefined;
  readonly promptTemplate?: DelimitedDocumentPromptTemplate | undefined;
  readonly budget?: LlmInvocationBudgetTracker | undefined;
  readonly confidence?: number | undefined;
}

export async function extractLlmEntities(
  params: ExtractLlmEntitiesParams,
): Promise<readonly EntityMention[]> {
  const {
    input,
    llm,
    ctx,
    providerName,
    schema,
    budget,
    confidence = 0.75,
  } = params;
  const executor = params.executor ?? createProviderExecutor();
  const promptTemplate = params.promptTemplate ?? DEFAULT_LLM_ENTITY_PROMPT;
  const allowed = schema?.allowedTypes;

  const result = await invokeStructuredLlm(
    llm,
    executor,
    {
      messages: renderDelimitedDocumentMessages(promptTemplate, input.text),
      structuredOutput: {
        mode: 'json_schema',
        schema: { type: 'object' },
      },
    },
    ctx,
    {
      schema: llmEntityPayloadSchema(),
      sourceTextForEvidence: input.text,
      extractEvidenceQuotes: (value) =>
        value.entities.map((entity) => ({ quote: entity.quote })),
      repairMaxAttempts: 1,
      ...(budget !== undefined ? { budget } : {}),
    },
  );

  if (result.value === undefined) {
    return [];
  }

  const mentions: EntityMention[] = [];
  for (const entity of result.value.entities) {
    const type = parseEntityType(entity.type);
    if (type === undefined) {
      continue;
    }
    if (allowed !== undefined && !allowed.includes(type)) {
      continue;
    }
    const quote = entity.quote;
    if (
      !input.text.includes(quote) &&
      !quoteAppearsRelaxed(input.text, quote)
    ) {
      continue;
    }
    const range = findQuoteRange(input.text, quote);
    if (range === undefined) {
      continue;
    }
    const surface = input.text.slice(range.start, range.end);
    mentions.push({
      text: surface,
      type,
      confidence: clamp01(confidence),
      range,
      provider: providerName,
      method: 'llm',
      ...(entity.name.length > 0 ? { canonical: entity.name } : {}),
    });
  }

  return mentions;
}

function quoteAppearsRelaxed(text: string, quote: string): boolean {
  const normalizedText = text.replace(/\s+/gu, ' ').trim();
  const normalizedQuote = quote.replace(/\s+/gu, ' ').trim();
  return normalizedText.includes(normalizedQuote);
}

function clamp01(value: number): number {
  if (value < 0) {
    return 0;
  }
  if (value > 1) {
    return 1;
  }
  return value;
}

export function isAllowedEntityType(
  type: string,
  schema: EntityExtractionSchema | undefined,
): type is EntityExtractionType {
  if (!isEntityExtractionType(type)) {
    return false;
  }
  if (schema === undefined) {
    return true;
  }
  return schema.allowedTypes.includes(type);
}
