import {
  cacheGetOrCompute,
  type CacheProvider,
  type ProcessingContext,
} from '@knowledge-graph/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestProcessingContext } from '../processing-context.js';

export interface CacheConformanceFactory {
  create(): CacheProvider | Promise<CacheProvider>;
  createProcessingContext?:
    ((workspaceRoot: string) => ProcessingContext) | undefined;
  dispose?: ((provider: CacheProvider) => Promise<void>) | undefined;
  /**
   * Deja pasar el tiempo indicado. Un servidor externo no ve el reloj simulado que se usa
   * por defecto y debe esperar de verdad.
   */
  advanceTime?: ((milliseconds: number) => Promise<void>) | undefined;
}

export interface DefineCacheConformanceSuiteOptions {
  readonly factory: CacheConformanceFactory;
  readonly suiteName?: string | undefined;
}

const DOCUMENT_TAG = (documentId: string): string => `document:${documentId}`;

/**
 * Registra la suite de conformidad de {@link CacheProvider} en el archivo de prueba
 * que la invoca.
 */
export function defineCacheConformanceSuite(
  options: DefineCacheConformanceSuiteOptions,
): void {
  const suiteName = options.suiteName ?? 'CacheProvider conformance suite';
  const createCtx =
    options.factory.createProcessingContext ?? createTestProcessingContext;

  describe(suiteName, () => {
    let provider: CacheProvider;
    let workspaceA: ProcessingContext;
    let workspaceB: ProcessingContext;

    beforeEach(async () => {
      provider = await options.factory.create();
      workspaceA = createCtx(`ws-a-${crypto.randomUUID()}`);
      workspaceB = createCtx(`ws-b-${crypto.randomUUID()}`);
    });

    afterEach(async () => {
      await options.factory.dispose?.(provider);
    });

    it('aisla entradas entre espacios de trabajo', async () => {
      await provider.set('only-a', { v: 1 }, undefined, workspaceA);
      expect(await provider.get('only-a', undefined, workspaceA)).toEqual({
        v: 1,
      });
      expect(
        await provider.get('only-a', undefined, workspaceB),
      ).toBeUndefined();
    });

    it('getMany y setMany conservan el orden de claves', async () => {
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
    });

    it('delete elimina solo las claves indicadas', async () => {
      await provider.set('stay', { ok: true }, undefined, workspaceA);
      await provider.set('go', { ok: true }, undefined, workspaceA);
      await provider.delete(['go'], undefined, workspaceA);
      expect(await provider.get('stay', undefined, workspaceA)).toEqual({
        ok: true,
      });
      expect(await provider.get('go', undefined, workspaceA)).toBeUndefined();
    });

    it('invalidar la etiqueta de un documento elimina solo sus entradas', async () => {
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
    });

    it('caduca entradas tras el TTL declarado', async () => {
      const { advanceTime } = options.factory;
      if (advanceTime === undefined) {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
      }
      try {
        await provider.set('ttl-key', { n: 1 }, { ttlMs: 1_000 }, workspaceA);
        expect(await provider.get('ttl-key', undefined, workspaceA)).toEqual({
          n: 1,
        });
        if (advanceTime === undefined) {
          vi.advanceTimersByTime(1_001);
        } else {
          await advanceTime(1_001);
        }
        expect(
          await provider.get('ttl-key', undefined, workspaceA),
        ).toBeUndefined();
      } finally {
        vi.useRealTimers();
      }
    });

    it('al sustituir una entrada deja de aplicar sus etiquetas anteriores', async () => {
      await provider.set('moved', 1, { tags: ['old'] }, workspaceA);
      await provider.set('moved', 2, { tags: ['new'] }, workspaceA);
      await provider.invalidateByTags(['old'], undefined, workspaceA);
      expect(await provider.get('moved', undefined, workspaceA)).toBe(2);
      await provider.invalidateByTags(['new'], undefined, workspaceA);
      expect(
        await provider.get('moved', undefined, workspaceA),
      ).toBeUndefined();
    });

    it('separa namespaces al leer, borrar e invalidar', async () => {
      if (!provider.capabilities.includes('namespaces')) {
        return;
      }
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
    });

    it('cacheGetOrCompute ejecuta el cálculo una sola vez por clave concurrente', async () => {
      let runs = 0;
      let release: (() => void) | undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const compute = async () => {
        runs += 1;
        await gate;
        return { runs };
      };

      const firstPromise = cacheGetOrCompute(
        provider,
        'coalesce',
        compute,
        undefined,
        workspaceA,
      );
      const secondPromise = cacheGetOrCompute(
        provider,
        'coalesce',
        compute,
        undefined,
        workspaceA,
      );
      await Promise.resolve();
      expect(runs).toBe(1);
      release?.();
      const [first, second] = await Promise.all([firstPromise, secondPromise]);

      expect(runs).toBe(1);
      expect(first).toEqual({ runs: 1 });
      expect(second).toEqual({ runs: 1 });
    });

    it('cacheGetOrCompute registra fallos de caché y devuelve el valor calculado', async () => {
      const warn = vi.fn();
      const ctx: ProcessingContext = {
        ...workspaceA,
        logger: {
          debug: vi.fn(),
          info: vi.fn(),
          warn,
          error: vi.fn(),
        },
      };
      const faulty: CacheProvider = {
        ...provider,
        name: 'faulty-wrapper',
        async get() {
          throw new Error('read failed');
        },
        async set() {
          throw new Error('write failed');
        },
      };
      let runs = 0;
      const value = await cacheGetOrCompute(
        faulty,
        'resilient',
        () => {
          runs += 1;
          return { ok: true };
        },
        undefined,
        ctx,
      );
      expect(runs).toBe(1);
      expect(value).toEqual({ ok: true });
      expect(warn).toHaveBeenCalled();
    });
  });
}
