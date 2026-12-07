import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createEntityResolutionProvider } from '../src/index.js';

const tech = (surface: string) => ({ surface, type: 'technology' as const });
const groups = (
  provider: ReturnType<typeof createEntityResolutionProvider>,
  names: readonly string[],
) => provider.resolve(names.map(tech)).clusters.map((item) => item.surfaces);

describe('restricciones', () => {
  it('normaliza los pares excluidos y los respeta de forma transitiva', () => {
    const names = ['Postgresqla', 'Postgresqlb', 'Postgresqlc'];
    expect(groups(createEntityResolutionProvider(), names)).toHaveLength(1);
    const provider = createEntityResolutionProvider({
      neverMergePairs: [{ left: 'postgresqla', right: ' POSTGRESQLC ' }],
    });
    const clusters = groups(provider, names);
    expect(clusters).toHaveLength(2);
    expect(
      clusters.some(
        (surfaces) =>
          surfaces.includes('Postgresqla') && surfaces.includes('Postgresqlc'),
      ),
    ).toBe(false);
  });

  it('un par excluido prevalece sobre el diccionario', () => {
    const provider = createEntityResolutionProvider({
      dictionary: [{ ...tech(''), canonical: 'Uno', aliases: ['Dos'] }],
      neverMergePairs: [{ left: 'uno', right: 'dos' }],
    });
    expect(groups(provider, ['Uno', 'Dos'])).toHaveLength(2);
  });

  it('no fusiona entidades declaradas distintas ni versiones', () => {
    const provider = createEntityResolutionProvider({
      dictionary: ['Componente A', 'Componente B'].map((canonical) => ({
        canonical,
        type: 'technology' as const,
        aliases: [],
      })),
    });
    expect(groups(provider, ['Componente A', 'Componente B'])).toHaveLength(2);
    expect(groups(provider, ['Python 2', 'Python 3'])).toHaveLength(2);
  });
});

it('elige la forma más frecuente y conserva todas', () => {
  const [cluster] = createEntityResolutionProvider().resolve(
    ['GRAPHQL', 'GraphQL', 'GraphQL', 'graphql'].map(tech),
  ).clusters;
  expect(cluster).toMatchObject({
    canonical: 'GraphQL',
    surfaces: ['GRAPHQL', 'GraphQL', 'graphql'],
  });
});

it('el resultado no depende del orden de entrada', () => {
  const provider = createEntityResolutionProvider({
    neverMergePairs: [{ left: 'abcdea', right: 'abcdec' }],
  });
  const name = fc
    .tuple(
      fc.constantFrom('abcde', 'Abcde', 'abcdf'),
      fc.constantFrom('a', 'b', 'c', 'C'),
    )
    .map((parts) => parts.join(''));
  fc.assert(
    fc.property(
      fc.array(name, { maxLength: 12 }).chain((names) =>
        fc.tuple(
          fc.constant(names),
          fc.shuffledSubarray(names, {
            minLength: names.length,
            maxLength: names.length,
          }),
        ),
      ),
      ([names, shuffled]) => {
        expect(provider.resolve(shuffled.map(tech))).toEqual(
          provider.resolve(names.map(tech)),
        );
      },
    ),
  );
});
