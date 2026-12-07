import {
  KnowledgeGraphConfigurationError,
  type RelationshipProvider,
} from '@knowledge-graph/contracts';

import { createCompositeRelationshipProvider } from './create-composite-relationship-provider.js';
import type { StructuralRelationshipProviderOptions } from './create-structural-relationship-provider.js';
import { createStructuralRelationshipProvider } from './create-structural-relationship-provider.js';

export interface CreateRelationshipProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly structural?: StructuralRelationshipProviderOptions | undefined;
}

/**
 * Construye un {@link RelationshipProvider} a partir de extractores opcionales.
 */
export function createRelationshipProvider(
  options: CreateRelationshipProviderOptions = {},
): RelationshipProvider {
  const members: RelationshipProvider[] = [];

  if (options.structural !== undefined) {
    members.push(createStructuralRelationshipProvider(options.structural));
  }

  if (members.length === 0) {
    members.push(
      createStructuralRelationshipProvider({
        ...(options.name !== undefined ? { name: options.name } : {}),
        ...(options.version !== undefined ? { version: options.version } : {}),
      }),
    );
  }

  if (members.length === 1) {
    const sole = members[0];
    if (sole === undefined) {
      throw new KnowledgeGraphConfigurationError(
        'createRelationshipProvider internal error: empty member.',
      );
    }
    return sole;
  }

  return createCompositeRelationshipProvider({
    providers: members,
    ...(options.name !== undefined ? { name: options.name } : {}),
    ...(options.version !== undefined ? { version: options.version } : {}),
  });
}
