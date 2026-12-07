import {
  assertCapability,
  isCommunityDetectionAlgorithm,
  type CommunityDetectInput,
  type CommunityDetectionResult,
  type CommunityProvider,
  type ProcessingContext,
} from '@knowledge-graph/contracts';

import { runCommunityDetection } from './detect.js';

export interface CreateCommunityProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
}

export function createCommunityProvider(
  options: CreateCommunityProviderOptions = {},
): CommunityProvider {
  const name = options.name ?? 'builtin';
  const version = options.version ?? '1.0.0';

  const provider: CommunityProvider = {
    name,
    version,
    kind: 'community',
    capabilities: [
      'louvain',
      'leiden',
      'label-propagation',
      'connected-components',
      'girvan-newman',
    ],
    execution: 'local',
    async detect(
      input: CommunityDetectInput,
      _ctx: ProcessingContext,
    ): Promise<CommunityDetectionResult> {
      void _ctx;
      const algorithm = input.options?.algorithm ?? 'louvain';
      if (isCommunityDetectionAlgorithm(algorithm)) {
        assertCapability(provider, algorithm);
      }
      return runCommunityDetection(input);
    },
  };

  return provider;
}
