import {
  isAnalyticsAlgorithm,
  type AnalyticsRunInput,
  type CommunityDetectInput,
  type GraphSnapshotExportPayload,
} from '@caeher/knowledge-graph-contracts';

import { expectContractError } from '../common-rules.js';
import { expect } from '../expect.js';
import { createClusteredLayoutInput, createSampleGraph } from '../fixtures.js';
import { frozen, rule, skip, type KindSpec } from '../rule.js';

/** Las categorías que calculan sobre un grafo o lo guardan en un archivo. */

const clustered = createClusteredLayoutInput(3, 6);
const GRAPH = {
  nodes: clustered.nodes.map(({ id }) => ({ id })),
  edges: clustered.edges,
};

export const analyticsSpec: KindSpec<'analytics'> = {
  operation: ({ provider }, ctx) =>
    provider.run(
      frozen({
        ...GRAPH,
        metrics: [{ algorithm: provider.capabilities[0] ?? 'degree' }],
      }),
      ctx,
    ),
  rules: [
    rule(
      'declared-algorithms',
      'cada algoritmo declarado da un valor finito por nodo, con versión y huella del grafo',
      async ({ provider, workspaceA }) => {
        const algorithms = provider.capabilities.filter(isAnalyticsAlgorithm);
        expect(algorithms.length, 'declared algorithms').toBeGreaterThan(0);
        for (const algorithm of algorithms) {
          const result = await provider.run(
            { ...GRAPH, metrics: [{ algorithm }] },
            workspaceA,
          );
          expect(
            result.nodeAnnotations.map(({ nodeId }) => nodeId).sort(),
            `nodes of ${algorithm}`,
          ).toEqual(GRAPH.nodes.map(({ id }) => id).sort());
          for (const annotation of result.nodeAnnotations) {
            expect(
              Number.isFinite(annotation.value),
              `finite value of ${algorithm}`,
            ).toBe(true);
            expect(
              annotation.algorithmVersion.length,
              'algorithmVersion',
            ).toBeGreaterThan(0);
            expect(annotation.graphFingerprint, 'fingerprint').toBe(
              result.graphFingerprint,
            );
          }
        }
      },
    ),
    rule(
      'determinism',
      'el orden de la entrada no cambia los valores ni la huella',
      async ({ provider, workspaceA }) => {
        const metrics = [{ algorithm: provider.capabilities[0] ?? 'degree' }];
        const values = async (input: Omit<AnalyticsRunInput, 'metrics'>) => {
          const result = await provider.run({ ...input, metrics }, workspaceA);
          return {
            fingerprint: result.graphFingerprint,
            values: result.nodeAnnotations
              .map(({ nodeId, value }) => `${nodeId}=${value.toFixed(9)}`)
              .sort(),
          };
        };
        expect(
          await values({
            nodes: [...GRAPH.nodes].reverse(),
            edges: [...GRAPH.edges].reverse(),
          }),
        ).toEqual(await values(GRAPH));
      },
    ),
    rule(
      'empty-graph',
      'acepta un grafo vacío',
      async ({ provider, workspaceA }) => {
        const result = await provider.run(
          {
            nodes: [],
            edges: [],
            metrics: [{ algorithm: provider.capabilities[0] ?? 'degree' }],
          },
          workspaceA,
        );
        expect(result.nodeAnnotations).toEqual([]);
      },
    ),
  ],
};

export const communitySpec: KindSpec<'community'> = {
  operation: ({ provider }, ctx) => provider.detect(frozen(GRAPH), ctx),
  rules: [
    rule(
      'partition',
      'cada algoritmo declarado asigna todos los nodos a comunidades con miembros reales',
      async ({ provider, workspaceA }) => {
        const ids = new Set(GRAPH.nodes.map(({ id }) => id));
        for (const algorithm of provider.capabilities) {
          const { communities } = await provider.detect(
            {
              ...GRAPH,
              options: {
                algorithm,
                seed: 1,
                maxCommunities: GRAPH.nodes.length,
              },
            },
            workspaceA,
          );
          const covered = new Set<string>();
          for (const { memberNodeIds } of communities) {
            expect(
              memberNodeIds.length,
              `members with ${algorithm}`,
            ).toBeGreaterThan(0);
            expect(
              new Set(memberNodeIds).size,
              `distinct members with ${algorithm}`,
            ).toBe(memberNodeIds.length);
            for (const id of memberNodeIds) {
              expect(ids.has(id), `member "${id}" exists`).toBe(true);
              covered.add(id);
            }
          }
          expect(covered.size, `covered nodes with ${algorithm}`).toBe(
            ids.size,
          );
          expect(
            new Set(communities.map(({ id }) => id)).size,
            `distinct ids with ${algorithm}`,
          ).toBe(communities.length);
        }
      },
    ),
    rule(
      'disconnected',
      'no une nodos de partes sin conexión',
      async ({ provider, workspaceA }) => {
        const part = (prefix: string): CommunityDetectInput => ({
          nodes: ['a', 'b', 'c'].map((name) => ({ id: prefix + name })),
          edges: ['ab', 'bc', 'ca'].map((pair) => ({
            id: prefix + pair,
            source: prefix + pair[0]!,
            target: prefix + pair[1]!,
            weight: 1,
          })),
        });
        const [left, right] = [part('l-'), part('r-')];
        const { communities } = await provider.detect(
          {
            nodes: [...left.nodes, ...right.nodes],
            edges: [...left.edges, ...right.edges],
            options: { seed: 1 },
          },
          workspaceA,
        );
        for (const { memberNodeIds } of communities) {
          expect(
            new Set(memberNodeIds.map((id) => id.slice(0, 2))).size,
            'parts in one community',
          ).toBe(1);
        }
      },
    ),
    rule(
      'determinism',
      'la misma semilla da las mismas comunidades',
      async ({ provider, workspaceA }) => {
        const groups = async () =>
          (
            await provider.detect(
              { ...GRAPH, options: { seed: 7 } },
              workspaceA,
            )
          ).communities
            .map(({ memberNodeIds }) => [...memberNodeIds].sort().join())
            .sort();
        expect(await groups()).toEqual(await groups());
      },
    ),
    rule(
      'empty-graph',
      'un grafo vacío no tiene comunidades',
      async ({ provider, workspaceA }) => {
        const result = await provider.detect(
          { nodes: [], edges: [] },
          workspaceA,
        );
        expect(result.communities).toEqual([]);
      },
    ),
  ],
};

const snapshot = createSampleGraph({ nodes: 12, edges: 20 });
const PAYLOAD: GraphSnapshotExportPayload = {
  ...snapshot,
  nodes: snapshot.nodes.map((node, index) =>
    index === 0
      ? {
          ...node,
          label: 'Comillas " y\nsaltos 🤖',
          provenance: [{ origin: 'extracted', documentId: 'doc' }],
        }
      : node,
  ),
};

async function readBody(body: string | AsyncIterable<string>): Promise<string> {
  if (typeof body === 'string') {
    return body;
  }
  let text = '';
  for await (const part of body) {
    text += part;
  }
  return text;
}

export const serializationSpec: KindSpec<'serialization'> = {
  operation: async ({ provider }, ctx) => {
    const { format } = provider.formats[0]!;
    const { body } = await provider.export(
      { snapshot: frozen(PAYLOAD), format },
      ctx,
    );
    return provider.import({ source: await readBody(body), format }, ctx);
  },
  rules: [
    rule(
      'round-trip',
      'cada formato recupera los mismos nodos y relaciones, también sin indicarlo',
      async ({ provider, workspaceA }) => {
        expect(provider.formats.length, 'formats').toBeGreaterThan(0);
        for (const { format, lostOnRoundTrip } of provider.formats) {
          const { body } = await provider.export(
            { snapshot: PAYLOAD, format },
            workspaceA,
          );
          const source = await readBody(body);
          for (const hint of [format, undefined]) {
            const { snapshot: restored, detectedFormat } =
              await provider.import({ source, format: hint }, workspaceA);
            expect(detectedFormat, 'detectedFormat').toBe(format);
            expect(restored.edges, `edges in ${format}`).toEqual(PAYLOAD.edges);
            if (!lostOnRoundTrip.includes('provenance')) {
              expect(restored.nodes, `nodes in ${format}`).toEqual(
                PAYLOAD.nodes,
              );
            }
          }
        }
      },
    ),
    rule(
      'include-provenance',
      'include.provenance: false no exporta la procedencia',
      async ({ provider, workspaceA }) => {
        for (const { format } of provider.formats) {
          const { body } = await provider.export(
            { snapshot: PAYLOAD, format, include: { provenance: false } },
            workspaceA,
          );
          const restored = await provider.import(
            { source: await readBody(body), format },
            workspaceA,
          );
          expect(
            restored.snapshot.nodes.flatMap(({ provenance }) => provenance),
          ).toEqual([]);
        }
      },
    ),
    rule(
      'invalid-source',
      'un archivo dañado se rechaza con un error del contrato',
      async ({ provider, workspaceA }) => {
        for (const { format } of provider.formats) {
          await expectContractError(
            provider.import({ source: '{"broken":', format }, workspaceA),
            format,
          );
        }
      },
    ),
  ],
};

export const similaritySpec: KindSpec<'similarity'> = {
  rules: [
    rule(
      'score-range',
      'las puntuaciones están dentro del rango declarado',
      ({ provider, options }) => {
        const { min, max } = provider.scoreRange;
        for (const left of options.values) {
          for (const right of options.values) {
            const score = provider.compare(left as never, right as never);
            expect(score, 'score').toBeGreaterThanOrEqual(min - 1e-9);
            expect(score, 'score').toBeLessThanOrEqual(max + 1e-9);
          }
        }
      },
    ),
    rule(
      'ranking',
      'lo parecido puntúa más que lo distinto',
      ({ provider, options: { values } }) => {
        const [query, similar, different] =
          values as unknown as readonly never[];
        expect(
          provider.compare(query!, similar!),
          'score of the similar value',
        ).toBeGreaterThan(provider.compare(query!, different!));
      },
    ),
    rule(
      'candidates',
      'scoreCandidates responde por cada candidato lo mismo que compare',
      ({ provider, options: { values } }) => {
        const [query, ...rest] = values as unknown as readonly never[];
        const candidates = rest.map((value, index) => ({
          id: `candidate-${String(index)}`,
          value,
        }));
        const scored = new Map(
          provider
            .scoreCandidates(query!, frozen(candidates))
            .map(({ id, score }) => [id, score]),
        );
        expect(scored.size, 'scored candidates').toBe(candidates.length);
        for (const { id, value } of candidates) {
          expect(scored.get(id), `score of ${id}`).toBeCloseTo(
            provider.compare(query!, value),
            9,
          );
        }
        expect(provider.scoreCandidates(query!, [])).toEqual([]);
      },
    ),
  ],
};

const ENTITIES = frozen([
  { surface: 'Ada Lovelace', type: 'person' as const },
  { surface: 'ada lovelace', type: 'person' as const },
  { surface: 'Londres', type: 'location' as const },
  { surface: 'Grace Hopper', type: 'person' as const },
]);

export const entityResolutionSpec: KindSpec<'entity-resolution'> = {
  rules: [
    rule(
      'partition',
      'cada forma recibida queda en un solo grupo de su mismo tipo',
      ({ provider }) => {
        const { clusters } = provider.resolve(ENTITIES);
        for (const { surface, type } of ENTITIES) {
          const owners = clusters.filter(
            (cluster) =>
              cluster.type === type && cluster.surfaces.includes(surface),
          );
          expect(owners.length, `clusters with "${surface}"`).toBe(1);
        }
      },
    ),
    rule(
      'merge',
      'une la misma forma con otras mayúsculas y separa nombres distintos',
      ({ provider }) => {
        const { clusters } = provider.resolve(ENTITIES);
        const clusterOf = (surface: string): number =>
          clusters.findIndex(({ surfaces }) => surfaces.includes(surface));
        expect(clusterOf('ada lovelace')).toBe(clusterOf('Ada Lovelace'));
        expect(
          clusterOf('Grace Hopper') === clusterOf('Ada Lovelace'),
          'different people share a cluster',
        ).toBe(false);
      },
    ),
    rule(
      'order-independence',
      'el orden de entrada no cambia los grupos',
      ({ provider }) => {
        const groups = (entities: typeof ENTITIES) =>
          provider
            .resolve(entities)
            .clusters.map(({ surfaces }) => [...surfaces].sort().join())
            .sort();
        expect(groups([...ENTITIES].reverse())).toEqual(groups(ENTITIES));
      },
    ),
  ],
};

export const sourceSpec: KindSpec<'source'> = {
  operation: async ({ provider }, ctx) => {
    for await (const entry of provider.list(ctx)) {
      if (entry.skipped === undefined) {
        return provider.read(entry, ctx);
      }
    }
    return undefined;
  },
  rules: [
    rule(
      'listing',
      'lista documentos con localizador y URI, sin repetir ninguno',
      async ({ provider, workspaceA }) => {
        const locators: string[] = [];
        for await (const entry of provider.list(workspaceA)) {
          expect(entry.uri.length, 'uri length').toBeGreaterThan(0);
          locators.push(entry.locator);
        }
        expect(locators.length, 'listed documents').toBeGreaterThan(0);
        expect(new Set(locators).size, 'distinct locators').toBe(
          locators.length,
        );
      },
    ),
    rule(
      'reading',
      'cada documento listado se puede leer, con una suma de control estable',
      async ({ provider, workspaceA }) => {
        let read = 0;
        for await (const entry of provider.list(workspaceA)) {
          if (entry.skipped !== undefined) {
            continue;
          }
          read += 1;
          const payload = await provider.read(entry, workspaceA);
          expect(payload.mimeType.length, 'mimeType').toBeGreaterThan(0);
          expect(payload.checksum.length, 'checksum').toBeGreaterThan(0);
          expect(payload.byteLength, 'byteLength').toBeGreaterThanOrEqual(0);
          expect(payload.origin.uri.length, 'origin.uri').toBeGreaterThan(0);
          const again = await provider.read(entry, workspaceA);
          expect(again.checksum, 'checksum of a second read').toBe(
            payload.checksum,
          );
        }
        if (read === 0) {
          skip('Every listed document is skipped.');
        }
      },
    ),
  ],
};
