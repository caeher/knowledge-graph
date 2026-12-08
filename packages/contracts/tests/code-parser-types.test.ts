import { describe, expect, it } from 'vitest';

import {
  isCodeParseWarningCode,
  isCodeRelationType,
  isCodeSymbolKind,
} from '../src/index.js';

describe('code parser contract guards', () => {
  it('accepts the builtin symbol kinds and relation types', () => {
    expect(isCodeSymbolKind('file')).toBe(true);
    expect(isCodeSymbolKind('module')).toBe(true);
    expect(isCodeSymbolKind('class')).toBe(true);
    expect(isCodeSymbolKind('interface')).toBe(true);
    expect(isCodeSymbolKind('function')).toBe(true);
    expect(isCodeSymbolKind('method')).toBe(true);
    expect(isCodeSymbolKind('variable')).toBe(false);

    expect(isCodeRelationType('DEFINES')).toBe(true);
    expect(isCodeRelationType('IMPORTS')).toBe(true);
    expect(isCodeRelationType('EXTENDS')).toBe(true);
    expect(isCodeRelationType('IMPLEMENTS')).toBe(true);
    expect(isCodeRelationType('CALLS')).toBe(true);
    expect(isCodeRelationType('DEPENDS_ON')).toBe(true);
    expect(isCodeRelationType('REFERENCES')).toBe(false);
  });

  it('accepts documented warning codes', () => {
    expect(isCodeParseWarningCode('syntax_error')).toBe(true);
    expect(isCodeParseWarningCode('unresolved_import')).toBe(true);
    expect(isCodeParseWarningCode('unresolved_call')).toBe(true);
    expect(isCodeParseWarningCode('unsupported_language')).toBe(true);
    expect(isCodeParseWarningCode('query_error')).toBe(true);
    expect(isCodeParseWarningCode('timeout')).toBe(false);
  });
});
