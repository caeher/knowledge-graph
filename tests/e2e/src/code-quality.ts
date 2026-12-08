import type {
  CodeReference,
  CodeSymbol,
  ParseCodeRepositoryResult,
} from '@caeher/knowledge-graph-contracts';

import {
  GOLD_CODE_RELATIONS,
  GOLD_CODE_SYMBOLS,
  QUALITY_THRESHOLD,
  type GoldCodeRelation,
  type GoldCodeSymbol,
} from './gold.js';

export interface CodeQualityReport {
  readonly symbols: {
    readonly expected: number;
    readonly predicted: number;
    readonly hits: number;
    readonly precision: number;
    readonly coverage: number;
  };
  readonly relationships: {
    readonly expected: number;
    readonly predicted: number;
    readonly hits: number;
    readonly precision: number;
    readonly coverage: number;
  };
  readonly missingSymbols: readonly GoldCodeSymbol[];
  readonly extraSymbols: readonly GoldCodeSymbol[];
  readonly missingRelationships: readonly GoldCodeRelation[];
  readonly extraRelationships: readonly GoldCodeRelation[];
  readonly duplicateHomonyms: readonly GoldCodeSymbol[];
  readonly passed: boolean;
}

function ratio(numerator: number, denominator: number): number {
  return denominator === 0 ? 1 : numerator / denominator;
}

function symbolKey(symbol: GoldCodeSymbol): string {
  return `${symbol.kind}\t${symbol.filePath}\t${symbol.name}`;
}

function relationKey(relation: GoldCodeRelation): string {
  return [
    relation.type,
    relation.sourceFile,
    relation.sourceName,
    relation.targetFile,
    relation.targetName,
  ].join('\t');
}

const SCORED_CODE_KINDS = new Set(['function', 'class', 'method', 'interface']);

function scoredSymbols(symbols: readonly CodeSymbol[]): GoldCodeSymbol[] {
  return symbols
    .filter((symbol) => SCORED_CODE_KINDS.has(symbol.kind))
    .map((symbol) => ({
      kind: symbol.kind,
      name: symbol.name,
      filePath: symbol.filePath,
    }));
}

const SCORED_CODE_RELATION_TYPES = new Set(
  GOLD_CODE_RELATIONS.map((relation) => relation.type),
);

function scoredRelations(
  symbols: readonly CodeSymbol[],
  references: readonly CodeReference[],
): GoldCodeRelation[] {
  const byId = new Map(symbols.map((symbol) => [symbol.id, symbol]));
  return references
    .filter(
      (reference) =>
        reference.resolved &&
        reference.targetId !== undefined &&
        SCORED_CODE_RELATION_TYPES.has(reference.type),
    )
    .flatMap((reference) => {
      const source = byId.get(reference.sourceId);
      const target = byId.get(reference.targetId ?? '');
      if (source === undefined || target === undefined) {
        return [];
      }
      return [
        {
          type: reference.type,
          sourceFile: source.filePath,
          sourceName: source.name,
          targetFile: target.filePath,
          targetName: target.name,
        },
      ];
    });
}

export function measureCodeGraphQuality(
  graph: ParseCodeRepositoryResult,
): CodeQualityReport {
  const actualSymbols = scoredSymbols(graph.symbols);
  const actualRelations = scoredRelations(graph.symbols, graph.references);
  const expectedSymbolKeys = new Set(GOLD_CODE_SYMBOLS.map(symbolKey));
  const actualSymbolKeys = new Set(actualSymbols.map(symbolKey));
  const expectedRelationKeys = new Set(GOLD_CODE_RELATIONS.map(relationKey));
  const actualRelationKeys = new Set(actualRelations.map(relationKey));

  const missingSymbols = GOLD_CODE_SYMBOLS.filter(
    (symbol) => !actualSymbolKeys.has(symbolKey(symbol)),
  );
  const extraSymbols = actualSymbols.filter(
    (symbol) => !expectedSymbolKeys.has(symbolKey(symbol)),
  );
  const missingRelationships = GOLD_CODE_RELATIONS.filter(
    (relation) => !actualRelationKeys.has(relationKey(relation)),
  );
  const extraRelationships = actualRelations.filter(
    (relation) => !expectedRelationKeys.has(relationKey(relation)),
  );

  const apps = graph.symbols.filter(
    (symbol) => symbol.kind === 'class' && symbol.name === 'App',
  );
  const duplicateHomonyms =
    apps.length > 1
      ? []
      : [{ kind: 'class', name: 'App', filePath: '(missing distinct files)' }];

  const symbolHits = GOLD_CODE_SYMBOLS.length - missingSymbols.length;
  const relationHits = GOLD_CODE_RELATIONS.length - missingRelationships.length;
  const symbols = {
    expected: GOLD_CODE_SYMBOLS.length,
    predicted: actualSymbols.length,
    hits: symbolHits,
    precision: ratio(symbolHits, actualSymbols.length),
    coverage: ratio(symbolHits, GOLD_CODE_SYMBOLS.length),
  };
  const relationships = {
    expected: GOLD_CODE_RELATIONS.length,
    predicted: actualRelations.length,
    hits: relationHits,
    precision: ratio(relationHits, actualRelations.length),
    coverage: ratio(relationHits, GOLD_CODE_RELATIONS.length),
  };

  const passed =
    symbols.precision >= QUALITY_THRESHOLD.precision &&
    symbols.coverage >= QUALITY_THRESHOLD.coverage &&
    relationships.precision >= QUALITY_THRESHOLD.precision &&
    relationships.coverage >= QUALITY_THRESHOLD.coverage &&
    extraSymbols.length === 0 &&
    extraRelationships.length === 0 &&
    apps.length === 2;

  return {
    symbols,
    relationships,
    missingSymbols,
    extraSymbols,
    missingRelationships,
    extraRelationships,
    duplicateHomonyms,
    passed,
  };
}

export function formatCodeQualityDiff(report: CodeQualityReport): string {
  const formatSymbol = (symbol: GoldCodeSymbol) =>
    `${symbol.kind}:${symbol.filePath}#${symbol.name}`;
  const formatRelation = (relation: GoldCodeRelation) =>
    `${relation.sourceFile}#${relation.sourceName} -[${relation.type}]-> ${relation.targetFile}#${relation.targetName}`;
  const section = (title: string, items: readonly string[]) =>
    items.length === 0
      ? undefined
      : `${title}:\n${items.map((item) => `  - ${item}`).join('\n')}`;
  return [
    `code symbols precision=${String(report.symbols.precision)} coverage=${String(report.symbols.coverage)}`,
    `code relationships precision=${String(report.relationships.precision)} coverage=${String(report.relationships.coverage)}`,
    section('missing symbols', report.missingSymbols.map(formatSymbol)),
    section('extra symbols', report.extraSymbols.map(formatSymbol)),
    section(
      'missing relationships',
      report.missingRelationships.map(formatRelation),
    ),
    section(
      'extra relationships',
      report.extraRelationships.map(formatRelation),
    ),
    section('homonym failures', report.duplicateHomonyms.map(formatSymbol)),
  ]
    .filter((line): line is string => line !== undefined)
    .join('\n');
}
