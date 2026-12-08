import type {
  ExtractRelationshipsInput,
  ProcessingContext,
  RelationshipMention,
} from '@caeher/knowledge-graph-contracts';

export interface RelationshipPropertyMatch {
  readonly key: string;
  readonly equals: string;
}

export interface RelationshipRuleDefinition {
  readonly id: string;
  readonly type: string;
  readonly sourceType?: string | undefined;
  readonly targetType?: string | undefined;
  readonly pattern?: string | undefined;
  readonly flags?: string | undefined;
  readonly sourceCapture?: number | undefined;
  readonly targetCapture?: number | undefined;
  readonly sourceProperty?: RelationshipPropertyMatch | undefined;
  readonly targetProperty?: RelationshipPropertyMatch | undefined;
  readonly confidence?: number | undefined;
  readonly directed?: boolean | undefined;
}

export type RelationshipRuleFn = (
  input: ExtractRelationshipsInput,
  ctx: ProcessingContext,
) => readonly RelationshipMention[] | Promise<readonly RelationshipMention[]>;

export type RelationshipRuleSource =
  | {
      readonly kind: 'declarative';
      readonly definition: RelationshipRuleDefinition;
    }
  | {
      readonly kind: 'function';
      readonly id: string;
      readonly apply: RelationshipRuleFn;
    };
