import { expect } from '../expect.js';
import { requires, rule, type KindSpec } from '../rule.js';

const DOCUMENT_TAG = (documentId: string): string => `document:${documentId}`;

export const cacheSpec: KindSpec<'cache'> = {
  operation: async ({ provider }, ctx) => {
    await provider.set('operation', 1, undefined, ctx);
    return provider.get('operation', undefined, ctx);
  },
  rules: [
    rule(
      'workspace-isolation',
      'aisla entradas entre espacios de trabajo',
      async ({ provider, workspaceA, workspaceB }) => {
        await provider.set('only-a', { v: 1 }, undefined, workspaceA);
        expect(await provider.get('only-a', undefined, workspaceA)).toEqual({
          v: 1,
        });
        expect(
          await provider.get('only-a', undefined, workspaceB),
        ).toBeUndefined();
      },
    ),
    rule(
      'batch-order',
      'getMany y setMany conservan el orden de claves',
      async ({ provider, workspaceA }) => {
        await provider.setMany(
          [
            { key: 'a', value: 1 },
            { key: 'b', value: 2, options: { tags: ['group:1'] } },
          ],
          workspaceA,
        );
        const values = await provider.getMany(
          ['a', 'b', 'missing'],
          undefined,
          workspaceA,
        );
        expect(values).toEqual([1, 2, undefined]);
      },
    ),
    rule(
      'delete',
      'delete elimina solo las claves indicadas',
      async ({ provider, workspaceA }) => {
        await provider.set('stay', { ok: true }, undefined, workspaceA);
        await provider.set('go', { ok: true }, undefined, workspaceA);
        await provider.delete(['go'], undefined, workspaceA);
        expect(await provider.get('stay', undefined, workspaceA)).toEqual({
          ok: true,
        });
        expect(await provider.get('go', undefined, workspaceA)).toBeUndefined();
      },
    ),
    rule(
      'tag-invalidation',
      'invalidar la etiqueta de un documento elimina solo sus entradas',
      async ({ provider, workspaceA }) => {
        const docA = 'doc-a';
        const docB = 'doc-b';
        await provider.set(
          'embed-a',
          { vector: [1, 0] },
          { tags: [DOCUMENT_TAG(docA), 'kind:embedding'] },
          workspaceA,
        );
        await provider.set(
          'embed-b',
          { vector: [0, 1] },
          { tags: [DOCUMENT_TAG(docB), 'kind:embedding'] },
          workspaceA,
        );
        await provider.set(
          'global',
          { shared: true },
          { tags: ['kind:pipeline'] },
          workspaceA,
        );

        await provider.invalidateByTags(
          [DOCUMENT_TAG(docA)],
          undefined,
          workspaceA,
        );

        expect(
          await provider.get('embed-a', undefined, workspaceA),
        ).toBeUndefined();
        expect(await provider.get('embed-b', undefined, workspaceA)).toEqual({
          vector: [0, 1],
        });
        expect(await provider.get('global', undefined, workspaceA)).toEqual({
          shared: true,
        });
      },
    ),
    rule(
      'ttl',
      'caduca las entradas cuando pasa su TTL',
      async ({ provider, workspaceA }) => {
        requires(provider, 'ttl');
        await provider.set('ttl-key', { n: 1 }, { ttlMs: 300 }, workspaceA);
        await provider.set('no-ttl', { n: 2 }, undefined, workspaceA);
        expect(await provider.get('ttl-key', undefined, workspaceA)).toEqual({
          n: 1,
        });
        // Espera real: un servidor externo no ve un reloj simulado.
        await new Promise((resolve) => setTimeout(resolve, 400));
        expect(
          await provider.get('ttl-key', undefined, workspaceA),
        ).toBeUndefined();
        expect(await provider.get('no-ttl', undefined, workspaceA)).toEqual({
          n: 2,
        });
      },
    ),
    rule(
      'tag-replacement',
      'al sustituir una entrada deja de aplicar sus etiquetas anteriores',
      async ({ provider, workspaceA }) => {
        await provider.set('moved', 1, { tags: ['old'] }, workspaceA);
        await provider.set('moved', 2, { tags: ['new'] }, workspaceA);
        await provider.invalidateByTags(['old'], undefined, workspaceA);
        expect(await provider.get('moved', undefined, workspaceA)).toBe(2);
        await provider.invalidateByTags(['new'], undefined, workspaceA);
        expect(
          await provider.get('moved', undefined, workspaceA),
        ).toBeUndefined();
      },
    ),
    rule(
      'namespaces',
      'separa namespaces al leer, borrar e invalidar',
      async ({ provider, workspaceA }) => {
        requires(provider, 'namespaces');
        for (const namespace of ['one', 'two']) {
          await provider.set(
            'key',
            namespace,
            { namespace, tags: ['shared'] },
            workspaceA,
          );
        }
        const read = () =>
          Promise.all(
            ['one', 'two'].map((namespace) =>
              provider.get('key', { namespace }, workspaceA),
            ),
          );
        expect(await read()).toEqual(['one', 'two']);
        await provider.invalidateByTags(
          ['shared'],
          { namespace: 'one' },
          workspaceA,
        );
        expect(await read()).toEqual([undefined, 'two']);
        await provider.invalidateByTags(['shared'], undefined, workspaceA);
        expect(await read()).toEqual([undefined, undefined]);
      },
    ),
    rule(
      'defensive-copy',
      'get no comparte referencias con lo guardado',
      async ({ provider, workspaceA }) => {
        const value = { list: [1] };
        await provider.set('copy', value, undefined, workspaceA);
        value.list.push(2);
        const stored = (await provider.get(
          'copy',
          undefined,
          workspaceA,
        )) as typeof value;
        expect(stored).toEqual({ list: [1] });
        stored.list.push(3);
        expect(await provider.get('copy', undefined, workspaceA)).toEqual({
          list: [1],
        });
      },
    ),
  ],
};
