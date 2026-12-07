import { KnowledgeGraphUnsupportedCapabilityError } from '../errors.js';
import { assertCapability } from '../provider-capabilities.js';
import {
  collectVectorFilterLeafOperators,
  type VectorFilter,
} from './vector-storage-filter.js';
import type { VectorStorageProvider } from './vector-storage-provider.js';
import type {
  VectorDistanceMetric,
  VectorStorageLimits,
} from './vector-storage-types.js';

export function requireVectorStorageLimits(
  provider: VectorStorageProvider,
): VectorStorageLimits {
  const limits = provider.vectorStorageLimits;
  if (limits === undefined) {
    throw new KnowledgeGraphUnsupportedCapabilityError(
      `Vector storage provider "${provider.name}" must declare vectorStorageLimits.`,
      { context: { provider: provider.name, kind: provider.kind } },
    );
  }
  return limits;
}

export function assertVectorStorageMetricSupported(
  provider: VectorStorageProvider,
  metric: VectorDistanceMetric,
): void {
  const limits = requireVectorStorageLimits(provider);
  if (limits.supportedMetrics.includes(metric)) {
    return;
  }

  throw new KnowledgeGraphUnsupportedCapabilityError(
    `Provider "${provider.name}" (vector-storage) does not support metric "${metric}".`,
    {
      context: {
        provider: provider.name,
        kind: provider.kind,
        metric,
        supportedMetrics: limits.supportedMetrics,
      },
    },
  );
}

export function assertVectorStorageFilterSupported(
  provider: VectorStorageProvider,
  filter: VectorFilter | undefined,
): void {
  if (filter === undefined) {
    return;
  }

  const limits = requireVectorStorageLimits(provider);
  const operators = collectVectorFilterLeafOperators(filter);
  for (const operator of operators) {
    if (limits.supportedFilterOperators.includes(operator)) {
      continue;
    }

    throw new KnowledgeGraphUnsupportedCapabilityError(
      `Provider "${provider.name}" (vector-storage) does not support filter operator "${operator}".`,
      {
        context: {
          provider: provider.name,
          kind: provider.kind,
          operator,
          supportedFilterOperators: limits.supportedFilterOperators,
        },
      },
    );
  }
}

export function assertVectorStorageStrongConsistencyCapability(
  provider: VectorStorageProvider,
): void {
  assertCapability(provider, 'strong-consistency');
}

export function assertVectorStoragePreFilterCapability(
  provider: VectorStorageProvider,
): void {
  assertCapability(provider, 'pre-filter');
}

export function assertVectorStoragePostFilterCapability(
  provider: VectorStorageProvider,
): void {
  assertCapability(provider, 'post-filter');
}

export function throwVectorStorageUnsupportedCapability(
  provider: VectorStorageProvider,
  capability: string,
): never {
  throw new KnowledgeGraphUnsupportedCapabilityError(
    `Provider "${provider.name}" (vector-storage) does not support capability "${capability}".`,
    {
      context: {
        provider: provider.name,
        kind: provider.kind,
        capability,
      },
    },
  );
}
