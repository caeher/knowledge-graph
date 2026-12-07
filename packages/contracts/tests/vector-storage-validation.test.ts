import { describe, expect, it } from 'vitest';

import {
  KnowledgeGraphValidationError,
  assertVectorDimensions,
} from '../src/index.js';

describe('assertVectorDimensions', () => {
  it('lanza error de validación tipado ante dimensión incorrecta', () => {
    expect(() =>
      assertVectorDimensions(3, [1, 0], 'records[0].vector'),
    ).toThrow(KnowledgeGraphValidationError);
  });
});
