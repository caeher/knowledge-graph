import 'server-only';

import { KnowledgeGraphNotFoundError } from '@caeher/knowledge-graph-contracts';
import type { KnowledgeGraph } from '@caeher/knowledge-graph';
import type {
  GraphNode,
  Provenance,
} from '@caeher/knowledge-graph-graph-model';

import type { EdgeEvidence, NodeDetails } from '@/lib/api-types';

const MAX_EVIDENCE = 3;
const MAX_QUOTE = 280;

/** Relaciones de un nodo con su evidencia, documentos de los que procede y backlinks. */
export async function describeNode(
  graph: KnowledgeGraph,
  id: string,
): Promise<NodeDetails> {
  const node = await graph.nodes.get(id);
  if (node === undefined) {
    throw new KnowledgeGraphNotFoundError(`El nodo «${id}» no existe.`);
  }
  const cache = new Map<string, Promise<GraphNode | undefined>>();
  const load = (nodeId: string): Promise<GraphNode | undefined> => {
    const pending = cache.get(nodeId) ?? graph.nodes.get(nodeId);
    cache.set(nodeId, pending);
    return pending;
  };
  const toEvidence = async (provenance: Provenance): Promise<EdgeEvidence> => {
    const { origin, provider, method, confidence, documentId, textRange } =
      provenance;
    const document =
      documentId === undefined ? undefined : await load(documentId);
    const quote =
      textRange === undefined
        ? undefined
        : document?.content?.slice(textRange.start, textRange.end).trim();
    return {
      origin,
      ...(provider === undefined ? {} : { provider }),
      ...(method === undefined ? {} : { method }),
      ...(confidence === undefined ? {} : { confidence }),
      ...(document === undefined
        ? {}
        : { documentId: document.id, documentLabel: document.label }),
      ...(quote === undefined || quote === ''
        ? {}
        : {
            quote:
              quote.length > MAX_QUOTE
                ? `${quote.slice(0, MAX_QUOTE)}…`
                : quote,
          }),
    };
  };

  const snapshot = await graph.snapshot();
  const incident = snapshot.edges.filter(
    ({ source, target }) => source === id || target === id,
  );
  const edges = await Promise.all(
    incident.map(async (edge) => ({
      edge,
      evidence: await Promise.all(
        edge.provenance.slice(0, MAX_EVIDENCE).map(toEvidence),
      ),
    })),
  );
  const documentIds = new Set(
    [
      ...node.provenance,
      ...incident.flatMap((edge) => edge.provenance),
    ].flatMap(({ documentId }) => documentId ?? []),
  );
  documentIds.delete(id);
  const documents = (await Promise.all([...documentIds].map(load))).flatMap(
    (document) =>
      document === undefined
        ? []
        : [{ id: document.id, label: document.label }],
  );
  const backlinks = await Promise.all(
    (await graph.backlinks(id)).map(async ({ sourceId, fragment }) => ({
      sourceId,
      sourceLabel: (await load(sourceId))?.label ?? sourceId,
      fragment,
    })),
  );
  return { edges, documents, backlinks };
}
