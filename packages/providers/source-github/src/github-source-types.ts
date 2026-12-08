import type { SecretRef } from '@caeher/knowledge-graph-contracts';
import type { FetchLike } from '@caeher/knowledge-graph-provider-source-web';

export interface GithubSourceOptions {
  readonly owner: string;
  readonly repo: string;
  readonly ref: string;
  readonly paths?: readonly string[] | undefined;
  readonly includeIssues?: boolean | undefined;
  readonly includeDiscussions?: boolean | undefined;
  readonly token?: SecretRef | undefined;
  readonly apiBaseUrl?: string | undefined;
  readonly fetch?: FetchLike | undefined;
  readonly allowPrivateAddresses?: boolean | undefined;
  readonly name?: string | undefined;
}
