import {
  KnowledgeGraphValidationError,
  readVectorMetadataField,
  type GraphStorageFilter,
  type ProcessingContext,
  type RetrievalAccessControl,
  type VectorFilter,
  type VectorFilterScalar,
} from '@caeher/knowledge-graph-contracts';
import type {
  GraphEdge,
  GraphNode,
  Provenance,
} from '@caeher/knowledge-graph-graph-model';
import type { GraphQuerySource } from '@caeher/knowledge-graph-query-engine';

type AccessMetadata = Readonly<Record<string, VectorFilterScalar>>;

/** Con más documentos permitidos, el filtro se aplica después de buscar. */
const MAX_PUSHED_DOCUMENTS = 1000;
const DOCUMENT_PAGE = 250;

export function assertWorkspaceAccess(
  access: RetrievalAccessControl,
  ctx: ProcessingContext,
): void {
  if (access.workspace !== ctx.workspace.root) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'access.workspace',
        reason: 'Workspace filter does not match the processing context.',
      },
    ]);
  }
}

export interface AccessPolicy {
  allows(element: GraphNode | GraphEdge): boolean;
  /**
   * Evidencia que se puede citar. Una entidad compartida solo muestra la de los
   * documentos permitidos.
   */
  visibleProvenance(element: GraphNode | GraphEdge): readonly Provenance[];
  /** Parte del filtro que puede aplicar el motor vectorial. */
  readonly vectorFilter?: VectorFilter | undefined;
}

const OPEN_POLICY: AccessPolicy = {
  allows: () => true,
  visibleProvenance: (element) => element.provenance,
};

async function listAllowedDocuments(
  source: GraphQuerySource,
  metadata: AccessMetadata,
): Promise<ReadonlySet<string>> {
  const filter: GraphStorageFilter = {
    op: 'and',
    filters: Object.entries(metadata).map(([path, value]) => ({
      op: 'eq',
      field: { scope: 'metadata', path },
      value,
    })),
  };
  const allowed = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await source.listNodes?.({
      types: ['document'],
      filter,
      cursor,
      limit: DOCUMENT_PAGE,
    });
    for (const node of page?.items ?? []) {
      allowed.add(node.id);
    }
    cursor = page?.nextCursor;
  } while (cursor !== undefined);
  return allowed;
}

export async function createAccessPolicy(
  source: GraphQuerySource,
  metadata: AccessMetadata,
): Promise<AccessPolicy> {
  const fields = Object.entries(metadata);
  if (fields.length === 0) {
    return OPEN_POLICY;
  }
  const documents = await listAllowedDocuments(source, metadata);
  /** `undefined`: el elemento no declara ninguno de los campos exigidos. */
  const ownDecision = (element: GraphNode | GraphEdge): boolean | undefined => {
    const values = fields.map(([path, expected]) => ({
      expected,
      actual: readVectorMetadataField(path, element.metadata),
    }));
    return values.every(({ actual }) => actual === undefined)
      ? undefined
      : values.every(({ actual, expected }) => actual === expected);
  };
  const fromAllowedDocument = (item: Provenance) =>
    item.documentId !== undefined && documents.has(item.documentId);
  const ownMetadata: VectorFilter = {
    op: 'and',
    filters: fields.map(([path, value]) => ({
      op: 'eq',
      field: { path },
      value,
    })),
  };
  return {
    allows: (element) =>
      ownDecision(element) ?? element.provenance.some(fromAllowedDocument),
    visibleProvenance: (element) =>
      ownDecision(element) === true
        ? element.provenance
        : element.provenance.filter(fromAllowedDocument),
    ...(documents.size > MAX_PUSHED_DOCUMENTS
      ? {}
      : {
          vectorFilter:
            documents.size === 0
              ? ownMetadata
              : {
                  op: 'or',
                  filters: [
                    ownMetadata,
                    {
                      op: 'in',
                      field: { path: 'documentId' },
                      values: [...documents],
                    },
                  ],
                },
        }),
  };
}

/**
 * Vista del grafo que solo contiene lo permitido. Como todas las búsquedas y la
 * expansión leen de ella, nada vetado ocupa un puesto ni sirve de paso.
 */
export function restrictSource(
  source: GraphQuerySource,
  policy: AccessPolicy,
): GraphQuerySource {
  const visible = (node: GraphNode | undefined) =>
    node !== undefined && policy.allows(node) ? node : undefined;
  const getNodes = async (ids: readonly string[]) =>
    (source.getNodes === undefined
      ? await Promise.all(ids.map((id) => source.getNode(id)))
      : await source.getNodes(ids)
    ).map(visible);
  return {
    signal: source.signal,
    supportsNativeTraversal: false,
    getNodes,
    async getNode(id) {
      return visible(await source.getNode(id));
    },
    async getNeighbors(query) {
      const result = await source.getNeighbors({
        ...query,
        includeNodes: false,
      });
      const candidates = result.edges.filter((edge) => policy.allows(edge));
      const endpoints = new Map<string, GraphNode>();
      for (const node of await getNodes([
        ...new Set(candidates.flatMap((edge) => [edge.source, edge.target])),
      ])) {
        if (node !== undefined) {
          endpoints.set(node.id, node);
        }
      }
      return {
        ...result,
        edges: candidates.filter(
          (edge) => endpoints.has(edge.source) && endpoints.has(edge.target),
        ),
        ...(query.includeNodes === false
          ? {}
          : { nodes: [...endpoints.values()] }),
      };
    },
    ...(source.listNodes === undefined
      ? {}
      : {
          async listNodes(query) {
            const page = await source.listNodes!(query);
            return {
              ...page,
              items: page.items.filter((node) => policy.allows(node)),
            };
          },
        }),
  };
}
