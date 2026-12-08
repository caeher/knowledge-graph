import type {
  Community,
  GraphEdge,
  GraphMetadata,
  GraphNode,
  GraphSnapshot,
  JsonObject,
  Provenance,
} from '@caeher/knowledge-graph-graph-model';

import {
  booleanLiteral,
  literal,
  namedNode,
  numberLiteral,
  quad,
  type RdfQuad,
} from './terms.js';
import {
  DEFAULT_GRAPH_IRI,
  graphIri,
  KG_ALIASES,
  KG_CHUNK_ID,
  KG_COMMUNITY,
  KG_CONFIDENCE,
  KG_CONTENT,
  KG_CREATED_AT,
  KG_DIRECTED,
  KG_DOCUMENT_ID,
  KG_GRAPH,
  KG_HAS_PROVENANCE,
  KG_JSON,
  KG_KIND,
  KG_LABEL,
  KG_MEMBER,
  KG_METADATA,
  KG_METHOD,
  KG_NODE,
  KG_NODE_TYPE,
  KG_ORIGIN,
  KG_PROPERTIES,
  KG_PROVENANCE,
  KG_PROVIDER,
  KG_RELATIONSHIP,
  KG_RELATIONSHIP_TYPE,
  KG_SCHEMA_VERSION,
  KG_SOURCE,
  KG_TARGET,
  KG_TEXT_RANGE_END,
  KG_TEXT_RANGE_START,
  KG_UPDATED_AT,
  KG_WEIGHT,
  provenanceGraphIri,
  RDF_TYPE,
  resourceIri,
  SCHEMA_DESCRIPTION,
  SCHEMA_NAME,
  XSD_DATETIME,
} from './vocab.js';

function jsonLiteral(
  value: JsonObject,
): ReturnType<typeof literal> | undefined {
  if (Object.keys(value).length === 0) {
    return undefined;
  }
  return literal(JSON.stringify(value), KG_JSON);
}

function provenanceQuads(
  ownerIri: string,
  provenance: readonly Provenance[],
  defaultGraph: string,
  namedGraphs: boolean,
): RdfQuad[] {
  const quads: RdfQuad[] = [];
  provenance.forEach((item, index) => {
    const iri = `${ownerIri}/provenance/${String(index)}`;
    const graph = namedGraphs
      ? provenanceGraphIri(ownerIri, index)
      : defaultGraph;
    quads.push(
      quad(ownerIri, KG_HAS_PROVENANCE, namedNode(iri), defaultGraph),
      quad(iri, RDF_TYPE, namedNode(KG_PROVENANCE), graph),
      quad(iri, KG_KIND, literal('provenance'), graph),
      quad(iri, KG_ORIGIN, literal(item.origin), graph),
    );
    if (item.provider !== undefined) {
      quads.push(quad(iri, KG_PROVIDER, literal(item.provider), graph));
    }
    if (item.method !== undefined) {
      quads.push(quad(iri, KG_METHOD, literal(item.method), graph));
    }
    if (item.confidence !== undefined) {
      quads.push(
        quad(iri, KG_CONFIDENCE, numberLiteral(item.confidence), graph),
      );
    }
    if (item.documentId !== undefined) {
      quads.push(quad(iri, KG_DOCUMENT_ID, literal(item.documentId), graph));
    }
    if (item.chunkId !== undefined) {
      quads.push(quad(iri, KG_CHUNK_ID, literal(item.chunkId), graph));
    }
    if (item.textRange !== undefined) {
      quads.push(
        quad(
          iri,
          KG_TEXT_RANGE_START,
          numberLiteral(item.textRange.start),
          graph,
        ),
        quad(iri, KG_TEXT_RANGE_END, numberLiteral(item.textRange.end), graph),
      );
    }
  });
  return quads;
}

function metadataQuads(
  metadata: GraphMetadata,
  defaultGraph: string,
  baseIri: string,
): RdfQuad[] {
  const iri = graphIri(baseIri);
  const quads: RdfQuad[] = [
    quad(iri, RDF_TYPE, namedNode(KG_GRAPH), defaultGraph),
    quad(iri, KG_KIND, literal('graph'), defaultGraph),
    quad(iri, KG_SCHEMA_VERSION, literal(metadata.schemaVersion), defaultGraph),
    quad(
      iri,
      KG_CREATED_AT,
      literal(metadata.createdAt, XSD_DATETIME),
      defaultGraph,
    ),
    quad(
      iri,
      KG_UPDATED_AT,
      literal(metadata.updatedAt, XSD_DATETIME),
      defaultGraph,
    ),
  ];
  if (metadata.title !== undefined) {
    quads.push(quad(iri, SCHEMA_NAME, literal(metadata.title), defaultGraph));
  }
  if (metadata.description !== undefined) {
    quads.push(
      quad(
        iri,
        SCHEMA_DESCRIPTION,
        literal(metadata.description),
        defaultGraph,
      ),
    );
  }
  const properties = jsonLiteral(metadata.properties);
  if (properties !== undefined) {
    quads.push(quad(iri, KG_METADATA, properties, defaultGraph));
  }
  return quads;
}

function nodeQuads(
  node: GraphNode,
  defaultGraph: string,
  baseIri: string,
  namedGraphs: boolean,
): RdfQuad[] {
  const iri = resourceIri('node', node.id, baseIri);
  const quads: RdfQuad[] = [
    quad(iri, RDF_TYPE, namedNode(KG_NODE), defaultGraph),
    quad(iri, KG_KIND, literal('node'), defaultGraph),
    quad(iri, KG_NODE_TYPE, literal(node.type), defaultGraph),
    quad(iri, KG_LABEL, literal(node.label), defaultGraph),
    quad(iri, KG_WEIGHT, numberLiteral(node.weight), defaultGraph),
    quad(
      iri,
      KG_CREATED_AT,
      literal(node.createdAt, XSD_DATETIME),
      defaultGraph,
    ),
    quad(
      iri,
      KG_UPDATED_AT,
      literal(node.updatedAt, XSD_DATETIME),
      defaultGraph,
    ),
  ];
  for (const alias of node.aliases) {
    quads.push(quad(iri, KG_ALIASES, literal(alias), defaultGraph));
  }
  if (node.content !== undefined) {
    quads.push(quad(iri, KG_CONTENT, literal(node.content), defaultGraph));
  }
  const properties = jsonLiteral(node.properties);
  if (properties !== undefined) {
    quads.push(quad(iri, KG_PROPERTIES, properties, defaultGraph));
  }
  const metadata = jsonLiteral(node.metadata);
  if (metadata !== undefined) {
    quads.push(quad(iri, KG_METADATA, metadata, defaultGraph));
  }
  quads.push(
    ...provenanceQuads(iri, node.provenance, defaultGraph, namedGraphs),
  );
  return quads;
}

function edgeQuads(
  edge: GraphEdge,
  defaultGraph: string,
  baseIri: string,
  namedGraphs: boolean,
): RdfQuad[] {
  const iri = resourceIri('relationship', edge.id, baseIri);
  const quads: RdfQuad[] = [
    quad(iri, RDF_TYPE, namedNode(KG_RELATIONSHIP), defaultGraph),
    quad(iri, KG_KIND, literal('relationship'), defaultGraph),
    quad(iri, KG_RELATIONSHIP_TYPE, literal(edge.type), defaultGraph),
    quad(
      iri,
      KG_SOURCE,
      namedNode(resourceIri('node', edge.source, baseIri)),
      defaultGraph,
    ),
    quad(
      iri,
      KG_TARGET,
      namedNode(resourceIri('node', edge.target, baseIri)),
      defaultGraph,
    ),
    quad(iri, KG_DIRECTED, booleanLiteral(edge.directed), defaultGraph),
    quad(iri, KG_WEIGHT, numberLiteral(edge.weight), defaultGraph),
    quad(iri, KG_CONFIDENCE, numberLiteral(edge.confidence), defaultGraph),
    quad(
      iri,
      KG_CREATED_AT,
      literal(edge.createdAt, XSD_DATETIME),
      defaultGraph,
    ),
    quad(
      iri,
      KG_UPDATED_AT,
      literal(edge.updatedAt, XSD_DATETIME),
      defaultGraph,
    ),
  ];
  const properties = jsonLiteral(edge.properties);
  if (properties !== undefined) {
    quads.push(quad(iri, KG_PROPERTIES, properties, defaultGraph));
  }
  const metadata = jsonLiteral(edge.metadata);
  if (metadata !== undefined) {
    quads.push(quad(iri, KG_METADATA, metadata, defaultGraph));
  }
  quads.push(
    ...provenanceQuads(iri, edge.provenance, defaultGraph, namedGraphs),
  );
  return quads;
}

function communityQuads(
  community: Community,
  defaultGraph: string,
  baseIri: string,
): RdfQuad[] {
  const iri = resourceIri('community', community.id, baseIri);
  const quads: RdfQuad[] = [
    quad(iri, RDF_TYPE, namedNode(KG_COMMUNITY), defaultGraph),
    quad(iri, KG_KIND, literal('community'), defaultGraph),
  ];
  if (community.label !== undefined) {
    quads.push(quad(iri, KG_LABEL, literal(community.label), defaultGraph));
  }
  for (const memberId of community.memberNodeIds) {
    quads.push(
      quad(
        iri,
        KG_MEMBER,
        namedNode(resourceIri('node', memberId, baseIri)),
        defaultGraph,
      ),
    );
  }
  const properties = jsonLiteral(community.properties);
  if (properties !== undefined) {
    quads.push(quad(iri, KG_PROPERTIES, properties, defaultGraph));
  }
  const metadata = jsonLiteral(community.metadata);
  if (metadata !== undefined) {
    quads.push(quad(iri, KG_METADATA, metadata, defaultGraph));
  }
  return quads;
}

export function snapshotToQuads(
  snapshot: GraphSnapshot,
  options: { readonly baseIri: string; readonly namedGraphs: boolean },
): readonly RdfQuad[] {
  const defaultGraph = options.namedGraphs
    ? DEFAULT_GRAPH_IRI
    : graphIri(options.baseIri);
  const quads: RdfQuad[] = [
    ...metadataQuads(snapshot.metadata, defaultGraph, options.baseIri),
  ];
  for (const node of snapshot.nodes) {
    quads.push(
      ...nodeQuads(node, defaultGraph, options.baseIri, options.namedGraphs),
    );
  }
  for (const edge of snapshot.edges) {
    quads.push(
      ...edgeQuads(edge, defaultGraph, options.baseIri, options.namedGraphs),
    );
  }
  for (const community of snapshot.communities) {
    quads.push(...communityQuads(community, defaultGraph, options.baseIri));
  }
  return quads;
}
