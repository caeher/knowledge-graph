import type {
  CapabilityForKind,
  KnowledgeGraphErrorCode,
  Provider,
  ProviderKind,
  SecretRef,
  StandardSchema,
  ValidationIssue,
} from '../src/index.js';
import { expectTypeOf, test } from 'vitest';

test('error codes are a closed union', () => {
  expectTypeOf<'validation'>().toMatchTypeOf<KnowledgeGraphErrorCode>();
});

test('ValidationIssue exposes path and reason', () => {
  const issue = {
    path: 'field',
    reason: 'Invalid',
  } satisfies ValidationIssue;
  expectTypeOf(issue.path).toEqualTypeOf<string>();
  expectTypeOf(issue.reason).toEqualTypeOf<string>();
});

test('StandardSchema keeps vendor validate contract', () => {
  type Output = { id: string };
  const schema = {
    '~standard': {
      version: 1 as const,
      vendor: 'example',
      validate(value: unknown) {
        void value;
        return { value: { id: 'x' } satisfies Output };
      },
    },
  } satisfies StandardSchema<unknown, Output>;
  expectTypeOf(schema['~standard'].version).toEqualTypeOf<1>();
});

test('SecretRef requires kind and id', () => {
  expectTypeOf<SecretRef['kind']>().toEqualTypeOf<'secret_ref'>();
});

declare module '../src/provider-kinds.js' {
  interface ProviderCategoryCapabilityMapAugmentation {
    readonly 'demo-extension': DemoExtensionCapability;
  }
}

type DemoExtensionCapability = 'prefetch';

test('provider kinds can be extended via augmentation', () => {
  expectTypeOf<'demo-extension'>().toMatchTypeOf<ProviderKind>();
  expectTypeOf<'prefetch'>().toMatchTypeOf<
    CapabilityForKind<'demo-extension'>
  >();

  const extended = {
    name: 'demo',
    version: '0.0.1',
    kind: 'demo-extension',
    execution: 'local',
    capabilities: ['prefetch'],
  } satisfies Provider<'demo-extension'>;

  expectTypeOf(extended.kind).toEqualTypeOf<'demo-extension'>();
});
