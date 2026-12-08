import type { ProviderKind } from '@caeher/knowledge-graph-contracts';
import { describe, it } from 'vitest';

import { testProvider as register } from './provider-kit.js';
import type { OptionsArgument, ProviderFactory } from './types.js';

/** `testProvider` para Vitest, sin activar sus funciones globales. */
export function testProvider<K extends ProviderKind>(
  kind: K,
  factory: ProviderFactory<K>,
  ...[options]: OptionsArgument<K>
): void {
  const run = register as (
    kind: K,
    factory: ProviderFactory<K>,
    options: object,
  ) => void;
  run(kind, factory, { ...options, runner: { describe, it } });
}
