import {
  normalizeGraphSnapshotInput,
  type CommunityInput,
  type EdgeInput,
  type GraphMetadataInput,
  type GraphSnapshot,
  type JsonObject,
  type NodeInput,
  type ProvenanceInput,
  type ProvenanceOrigin,
} from '@caeher/knowledge-graph-graph-model';

import { RdfSerializationError } from './errors.js';
import { nquadsToQuads, turtleToQuads } from './parser.js';
import type { RdfQuad, RdfTerm } from './terms.js';
import {
  graphIri,
  idFromResourceIri,
  KG_ALIASES,
  KG_BASE,
  KG_CHUNK_ID,
  KG_COMMUNITY,
  KG_CONFIDENCE,
  KG_CONTENT,
  KG_CREATED_AT,
  KG_DIRECTED,
  KG_DOCUMENT_ID,
  KG_GRAPH,
  KG_HAS_PROVENANCE,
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
  RDF_TYPE,
  SCHEMA_DESCRIPTION,
  SCHEMA_NAME,
} from './vocab.js';
import type { RdfFormat } from './export-rdf.js';

const PROVENANCE_ORIGINS: readonly ProvenanceOrigin[] = [
  'explicit',
  'extracted',
  'structural',
  'inferred',
  'semantic',
  'manual',
];

function isProvenanceOrigin(value: string): value is ProvenanceOrigin {
  return (PROVENANCE_ORIGINS as readonly string[]).includes(value);
}

function literalValue(term: RdfTerm): string {
  switch (term.termType) {
    case 'Literal':
      return term.value;
    case 'NamedNode':
      return term.value;
    default: {
      const _exhaustive: never = term;
      return _exhaustive;
    }
  }
}

function namedValue(term: RdfTerm): string | undefined {
  return term.termType === 'NamedNode' ? term.value : undefined;
}

interface IndexedGraph {
  readonly types: ReadonlyMap<string, Set<string>>;
  readonly kinds: ReadonlyMap<string, string>;
  readonly values: ReadonlyMap<string, Map<string, RdfTerm[]>>;
}

function indexQuads(quads: readonly RdfQuad[]): IndexedGraph {
  const types = new Map<string, Set<string>>();
  const kinds = new Map<string, string>();
  const values = new Map<string, Map<string, RdfTerm[]>>();
  for (const item of quads) {
    const predicates = values.get(item.subject) ?? new Map<string, RdfTerm[]>();
    const terms = predicates.get(item.predicate) ?? [];
    terms.push(item.object);
    predicates.set(item.predicate, terms);
    values.set(item.subject, predicates);
    if (item.predicate === RDF_TYPE && item.object.termType === 'NamedNode') {
      const set = types.get(item.subject) ?? new Set<string>();
      set.add(item.object.value);
      types.set(item.subject, set);
    }
    if (item.predicate === KG_KIND && item.object.termType === 'Literal') {
      kinds.set(item.subject, item.object.value);
    }
  }
  return { types, kinds, values };
}

function firstLiteral(
  graph: IndexedGraph,
  subject: string,
  predicate: string,
): string | undefined {
  const term = graph.values.get(subject)?.get(predicate)?.[0];
  return term === undefined ? undefined : literalValue(term);
}

function firstNumber(
  graph: IndexedGraph,
  subject: string,
  predicate: string,
): number | undefined {
  const value = firstLiteral(graph, subject, predicate);
  if (value === undefined) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function firstIri(
  graph: IndexedGraph,
  subject: string,
  predicate: string,
): string | undefined {
  const term = graph.values.get(subject)?.get(predicate)?.[0];
  return term === undefined ? undefined : namedValue(term);
}

function allLiterals(
  graph: IndexedGraph,
  subject: string,
  predicate: string,
): string[] {
  return (graph.values.get(subject)?.get(predicate) ?? []).map((term) =>
    literalValue(term),
  );
}

function allIris(
  graph: IndexedGraph,
  subject: string,
  predicate: string,
): string[] {
  return (graph.values.get(subject)?.get(predicate) ?? [])
    .map((term) => namedValue(term))
    .filter((value): value is string => value !== undefined);
}

function parseJsonObject(value: string | undefined): JsonObject {
  if (value === undefined) {
    return {};
  }
  const parsed: unknown = JSON.parse(value);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new RdfSerializationError('Expected a JSON object literal.');
  }
  return parsed as JsonObject;
}

function provenanceFromSubject(
  graph: IndexedGraph,
  subject: string,
): ProvenanceInput {
  const origin = firstLiteral(graph, subject, KG_ORIGIN);
  if (origin === undefined || !isProvenanceOrigin(origin)) {
    throw new RdfSerializationError('Provenance is missing a valid origin.');
  }
  const provider = firstLiteral(graph, subject, KG_PROVIDER);
  const method = firstLiteral(graph, subject, KG_METHOD);
  const confidence = firstNumber(graph, subject, KG_CONFIDENCE);
  const documentId = firstLiteral(graph, subject, KG_DOCUMENT_ID);
  const chunkId = firstLiteral(graph, subject, KG_CHUNK_ID);
  const start = firstNumber(graph, subject, KG_TEXT_RANGE_START);
  const end = firstNumber(graph, subject, KG_TEXT_RANGE_END);
  return {
    origin,
    ...(provider === undefined ? {} : { provider }),
    ...(method === undefined ? {} : { method }),
    ...(confidence === undefined ? {} : { confidence }),
    ...(documentId === undefined ? {} : { documentId }),
    ...(chunkId === undefined ? {} : { chunkId }),
    ...(start === undefined || end === undefined
      ? {}
      : { textRange: { start, end } }),
  };
}

function metadataFromSubject(
  graph: IndexedGraph,
  subject: string | undefined,
): GraphMetadataInput {
  if (subject === undefined) {
    return {};
  }
  const title = firstLiteral(graph, subject, SCHEMA_NAME);
  const description = firstLiteral(graph, subject, SCHEMA_DESCRIPTION);
  const schemaVersion = firstLiteral(graph, subject, KG_SCHEMA_VERSION);
  const createdAt = firstLiteral(graph, subject, KG_CREATED_AT);
  const updatedAt = firstLiteral(graph, subject, KG_UPDATED_AT);
  return {
    properties: parseJsonObject(firstLiteral(graph, subject, KG_METADATA)),
    ...(schemaVersion === undefined ? {} : { schemaVersion }),
    ...(createdAt === undefined ? {} : { createdAt }),
    ...(updatedAt === undefined ? {} : { updatedAt }),
    ...(title === undefined ? {} : { title }),
    ...(description === undefined ? {} : { description }),
  };
}

function nodeFromSubject(
  graph: IndexedGraph,
  subject: string,
  baseIri: string,
): NodeInput {
  const type = firstLiteral(graph, subject, KG_NODE_TYPE);
  const label = firstLiteral(graph, subject, KG_LABEL);
  if (type === undefined || label === undefined) {
    throw new RdfSerializationError(`RDF node ${subject} is incomplete.`);
  }
  const content = firstLiteral(graph, subject, KG_CONTENT);
  const weight = firstNumber(graph, subject, KG_WEIGHT);
  const createdAt = firstLiteral(graph, subject, KG_CREATED_AT);
  const updatedAt = firstLiteral(graph, subject, KG_UPDATED_AT);
  return {
    id: idFromResourceIri(subject, 'node', baseIri),
    type,
    label,
    aliases: allLiterals(graph, subject, KG_ALIASES),
    properties: parseJsonObject(firstLiteral(graph, subject, KG_PROPERTIES)),
    metadata: parseJsonObject(firstLiteral(graph, subject, KG_METADATA)),
    provenance: allIris(graph, subject, KG_HAS_PROVENANCE).map((iri) =>
      provenanceFromSubject(graph, iri),
    ),
    ...(content === undefined ? {} : { content }),
    ...(weight === undefined ? {} : { weight }),
    ...(createdAt === undefined ? {} : { createdAt }),
    ...(updatedAt === undefined ? {} : { updatedAt }),
  };
}

function edgeFromSubject(
  graph: IndexedGraph,
  subject: string,
  baseIri: string,
): EdgeInput {
  const type = firstLiteral(graph, subject, KG_RELATIONSHIP_TYPE);
  const source = firstIri(graph, subject, KG_SOURCE);
  const target = firstIri(graph, subject, KG_TARGET);
  if (type === undefined || source === undefined || target === undefined) {
    throw new RdfSerializationError(
      `RDF relationship ${subject} is incomplete.`,
    );
  }
  const directedLiteral = firstLiteral(graph, subject, KG_DIRECTED);
  const directed =
    directedLiteral === undefined
      ? undefined
      : ['true', '1'].includes(directedLiteral);
  const weight = firstNumber(graph, subject, KG_WEIGHT);
  const confidence = firstNumber(graph, subject, KG_CONFIDENCE);
  const createdAt = firstLiteral(graph, subject, KG_CREATED_AT);
  const updatedAt = firstLiteral(graph, subject, KG_UPDATED_AT);
  return {
    id: idFromResourceIri(subject, 'relationship', baseIri),
    type,
    source: idFromResourceIri(source, 'node', baseIri),
    target: idFromResourceIri(target, 'node', baseIri),
    properties: parseJsonObject(firstLiteral(graph, subject, KG_PROPERTIES)),
    metadata: parseJsonObject(firstLiteral(graph, subject, KG_METADATA)),
    provenance: allIris(graph, subject, KG_HAS_PROVENANCE).map((iri) =>
      provenanceFromSubject(graph, iri),
    ),
    ...(directed === undefined ? {} : { directed }),
    ...(weight === undefined ? {} : { weight }),
    ...(confidence === undefined ? {} : { confidence }),
    ...(createdAt === undefined ? {} : { createdAt }),
    ...(updatedAt === undefined ? {} : { updatedAt }),
  };
}

function communityFromSubject(
  graph: IndexedGraph,
  subject: string,
  baseIri: string,
): CommunityInput {
  const label = firstLiteral(graph, subject, KG_LABEL);
  return {
    id: idFromResourceIri(subject, 'community', baseIri),
    memberNodeIds: allIris(graph, subject, KG_MEMBER).map((iri) =>
      idFromResourceIri(iri, 'node', baseIri),
    ),
    properties: parseJsonObject(firstLiteral(graph, subject, KG_PROPERTIES)),
    metadata: parseJsonObject(firstLiteral(graph, subject, KG_METADATA)),
    ...(label === undefined ? {} : { label }),
  };
}

export interface RdfImportOptions {
  readonly format: RdfFormat;
  readonly baseIri?: string;
}

export function importRdf(
  text: string,
  options: RdfImportOptions,
): GraphSnapshot {
  const baseIri = options.baseIri ?? KG_BASE;
  const quads = ((): RdfQuad[] => {
    switch (options.format) {
      case 'turtle':
        return turtleToQuads(text, graphIri(baseIri));
      case 'nquads':
        return nquadsToQuads(text);
      default: {
        const _exhaustive: never = options.format;
        return _exhaustive;
      }
    }
  })();
  const graph = indexQuads(quads);
  const nodes: NodeInput[] = [];
  const edges: EdgeInput[] = [];
  const communities: CommunityInput[] = [];
  let metadataSubject: string | undefined;

  for (const subject of graph.values.keys()) {
    const types = graph.types.get(subject) ?? new Set<string>();
    const kind = graph.kinds.get(subject);
    if (kind === 'graph' || types.has(KG_GRAPH)) {
      metadataSubject = subject;
      continue;
    }
    if (kind === 'node' || types.has(KG_NODE)) {
      nodes.push(nodeFromSubject(graph, subject, baseIri));
      continue;
    }
    if (kind === 'relationship' || types.has(KG_RELATIONSHIP)) {
      edges.push(edgeFromSubject(graph, subject, baseIri));
      continue;
    }
    if (kind === 'community' || types.has(KG_COMMUNITY)) {
      communities.push(communityFromSubject(graph, subject, baseIri));
    }
    if (kind === 'provenance' || types.has(KG_PROVENANCE)) {
      continue;
    }
  }

  return normalizeGraphSnapshotInput({
    metadata: metadataFromSubject(graph, metadataSubject),
    nodes,
    edges,
    communities,
  });
}
