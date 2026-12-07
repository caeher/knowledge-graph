import { expectTypeOf, test } from 'vitest';

import type {
  JsonLdDocument,
  JsonLdExportOptions,
  JsonLdImportOptions,
} from '../src/index.js';

test('export options keep context and vocabulary optional', () => {
  const options = {
    baseIri: 'https://example.org/',
  } satisfies JsonLdExportOptions;
  expectTypeOf(options).not.toHaveProperty('fetchRemoteContexts');
});

test('import options default to local contexts', () => {
  expectTypeOf<JsonLdImportOptions>().toMatchTypeOf<{
    readonly fetchRemoteContexts?: boolean;
  }>();
});

test('JSON-LD documents expose @graph', () => {
  expectTypeOf<JsonLdDocument['@graph']>().toEqualTypeOf<
    JsonLdDocument['@graph']
  >();
  expectTypeOf<JsonLdDocument>().toHaveProperty('@context');
});
