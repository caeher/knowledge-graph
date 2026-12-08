import type {
  ExtractRelationshipsInput,
  ParsedDocument,
  ParsedLink,
  ParsedSection,
  ParsedTag,
  RelationshipMention,
  RelationshipWarning,
} from '@caeher/knowledge-graph-contracts';
import {
  normalizeNodeInput,
  type NodeInput,
} from '@caeher/knowledge-graph-graph-model';

import type { NoteCatalog } from './note-catalog.js';
import { headingSlug, isExternalLinkTarget } from './note-path.js';
import { innermostSectionForRange, rangesOverlap } from './range-overlap.js';
import type {
  ExtractStructuralRelationshipsParams,
  StructuralExtractionResult,
} from './structural-types.js';

const STRUCTURAL_CONFIDENCE = 1;

export async function registerNote(
  catalog: NoteCatalog,
  input: ExtractRelationshipsInput,
): Promise<void> {
  const metadata = input.parsed?.metadata;
  const title = metadata?.title ?? input.title;
  await catalog.register({
    id: input.documentId,
    path: input.path,
    title,
    aliases: [
      ...(input.aliases ?? metadata?.aliases ?? []),
      ...(input.title === undefined || input.title === title
        ? []
        : [input.title]),
    ],
    pending: false,
    sections: input.parsed?.sections,
  });
}

export async function extractStructuralRelationships(
  params: ExtractStructuralRelationshipsParams,
): Promise<StructuralExtractionResult> {
  const { input, catalog, providerName, allowedTypes } = params;
  const mentions: RelationshipMention[] = [];
  const warnings: RelationshipWarning[] = [];
  const nodes = new Map<string, NodeInput>();

  const parsed = input.parsed;
  await registerNote(catalog, input);

  const documentContent =
    parsed?.text ??
    (parsed !== undefined &&
    input.chunkRange.start === 0 &&
    input.chunkRange.end === parsed.sourceLength
      ? input.text
      : undefined);
  addNode(nodes, {
    id: input.documentId,
    type: 'document',
    label: input.title ?? parsed?.metadata.title ?? input.documentId,
    aliases: [...(input.aliases ?? parsed?.metadata.aliases ?? [])],
    ...(documentContent !== undefined ? { content: documentContent } : {}),
    properties: {
      ...(input.path !== undefined ? { path: input.path } : {}),
      pending: false,
    },
    provenance: [
      {
        origin: 'structural',
        provider: providerName,
        method: 'structural',
        documentId: input.documentId,
        chunkId: input.chunkId,
      },
    ],
  });

  if (isAllowed('CONTAINS', allowedTypes)) {
    await pushContains(mentions, nodes, catalog, input, providerName, parsed);
  }

  if (parsed !== undefined && isAllowed('REFERENCES', allowedTypes)) {
    const links = parsed.links.filter((link) =>
      rangesOverlap(link.range, input.chunkRange),
    );
    for (const link of links) {
      const resolved = await resolveLink(
        catalog,
        input,
        parsed,
        link,
        warnings,
      );
      if (resolved === undefined) {
        continue;
      }
      mentions.push(
        mention({
          source: input.documentId,
          target: resolved,
          type: 'REFERENCES',
          origin: 'structural',
          provider: providerName,
          method: 'structural',
          documentId: input.documentId,
          chunkId: input.chunkId,
          textRange: link.range,
          confidence: STRUCTURAL_CONFIDENCE,
        }),
      );
      ensurePendingTarget(nodes, catalog, resolved, providerName, input);
    }
  }

  if (parsed !== undefined && isAllowed('MENTIONS', allowedTypes)) {
    const tags = parsed.tags.filter((tag) =>
      rangesOverlap(tag.range, input.chunkRange),
    );
    await pushTags(
      mentions,
      nodes,
      catalog,
      input,
      tags,
      providerName,
      allowedTypes,
    );
  }

  if (isAllowed('MENTIONS', allowedTypes)) {
    const entities = new Map(
      (input.entities ?? []).map((entity) => [entity.id, entity]),
    );
    for (const entity of entities.values()) {
      mentions.push(
        mention({
          source: input.documentId,
          target: entity.id,
          type: 'MENTIONS',
          origin: 'extracted',
          provider: providerName,
          method: 'structural',
          documentId: input.documentId,
          chunkId: input.chunkId,
          textRange: input.chunkRange,
          confidence: STRUCTURAL_CONFIDENCE,
        }),
      );
      addNode(nodes, {
        id: entity.id,
        type: entity.type ?? 'entity',
        label: entity.label ?? entity.id,
        provenance: [
          {
            origin: 'extracted',
            provider: providerName,
            method: 'structural',
            documentId: input.documentId,
            chunkId: input.chunkId,
          },
        ],
      });
    }
  }

  return {
    mentions,
    warnings,
    nodes: [...nodes.values()],
  };
}

async function pushContains(
  mentions: RelationshipMention[],
  nodes: Map<string, NodeInput>,
  catalog: NoteCatalog,
  input: ExtractRelationshipsInput,
  providerName: string,
  parsed: ParsedDocument | undefined,
): Promise<void> {
  const sections = parsed?.sections ?? [];
  for (const section of sections) {
    if (!rangesOverlap(section.range, input.chunkRange)) {
      continue;
    }
    const sectionId = await catalog.sectionNodeId(input.documentId, section);
    addNode(nodes, {
      id: sectionId,
      type: 'section',
      label: section.title,
      properties: { sectionId: section.id, level: section.level },
      provenance: [
        {
          origin: 'structural',
          provider: providerName,
          method: 'structural',
          documentId: input.documentId,
          chunkId: input.chunkId,
          textRange: section.range,
        },
      ],
    });
    mentions.push(
      mention({
        source: input.documentId,
        target: sectionId,
        type: 'CONTAINS',
        origin: 'structural',
        provider: providerName,
        method: 'structural',
        documentId: input.documentId,
        chunkId: input.chunkId,
        textRange: section.range,
        confidence: STRUCTURAL_CONFIDENCE,
      }),
    );
  }

  const parent = innermostSectionForRange(sections, input.chunkRange);
  addNode(nodes, {
    id: input.chunkId,
    type: 'chunk',
    label: input.chunkId,
    content: input.text,
    provenance: [
      {
        origin: 'structural',
        provider: providerName,
        method: 'structural',
        documentId: input.documentId,
        chunkId: input.chunkId,
        textRange: input.chunkRange,
      },
    ],
  });
  const container =
    parent === undefined
      ? input.documentId
      : await catalog.sectionNodeId(input.documentId, parent);
  mentions.push(
    mention({
      source: container,
      target: input.chunkId,
      type: 'CONTAINS',
      origin: 'structural',
      provider: providerName,
      method: 'structural',
      documentId: input.documentId,
      chunkId: input.chunkId,
      textRange: input.chunkRange,
      confidence: STRUCTURAL_CONFIDENCE,
    }),
  );
}

async function pushTags(
  mentions: RelationshipMention[],
  nodes: Map<string, NodeInput>,
  catalog: NoteCatalog,
  input: ExtractRelationshipsInput,
  tags: readonly ParsedTag[],
  providerName: string,
  allowedTypes: readonly string[] | undefined,
): Promise<void> {
  const seen = new Set<string>();
  for (const tag of tags) {
    const parts = tag.path.split('/').filter(Boolean);
    let prefix = '';
    let parentId: string | undefined;
    for (const part of parts) {
      prefix = prefix === '' ? part : `${prefix}/${part}`;
      const tagId = await catalog.tagNodeId(prefix);
      addNode(nodes, {
        id: tagId,
        type: 'tag',
        label: prefix,
        properties: { path: prefix },
        provenance: [
          {
            origin: 'extracted',
            provider: providerName,
            method: 'structural',
            documentId: input.documentId,
            chunkId: input.chunkId,
            textRange: tag.range,
          },
        ],
      });
      if (parentId !== undefined && isAllowed('CONTAINS', allowedTypes)) {
        const key = `${parentId}->${tagId}`;
        if (!seen.has(key)) {
          seen.add(key);
          mentions.push(
            mention({
              source: parentId,
              target: tagId,
              type: 'CONTAINS',
              origin: 'structural',
              provider: providerName,
              method: 'structural',
              documentId: input.documentId,
              chunkId: input.chunkId,
              textRange: tag.range,
              confidence: STRUCTURAL_CONFIDENCE,
            }),
          );
        }
      }
      parentId = tagId;
    }
    if (parentId !== undefined) {
      mentions.push(
        mention({
          source: input.documentId,
          target: parentId,
          type: 'MENTIONS',
          origin: 'extracted',
          provider: providerName,
          method: 'structural',
          documentId: input.documentId,
          chunkId: input.chunkId,
          textRange: tag.range,
          confidence: STRUCTURAL_CONFIDENCE,
        }),
      );
    }
  }
}

async function resolveLink(
  catalog: NoteCatalog,
  input: ExtractRelationshipsInput,
  parsed: ParsedDocument,
  link: ParsedLink,
  warnings: RelationshipWarning[],
): Promise<string | undefined> {
  if (isExternalLinkTarget(link.target)) {
    return undefined;
  }

  const heading = link.heading;
  if (link.target.trim() === '' && heading !== undefined) {
    return sectionOf(catalog, input.documentId, parsed.sections, heading);
  }

  const resolution = await catalog.resolve(link.target, heading, input.path);
  switch (resolution.status) {
    case 'matched':
      return resolution.id;
    case 'ambiguous':
      warnings.push({
        code: 'ambiguous-link',
        message: `Ambiguous link "${link.target}" matches ${resolution.candidateIds.join(', ')}.`,
        target: link.target,
        range: link.range,
      });
      return undefined;
    default: {
      const _exhaustive: never = resolution;
      return _exhaustive;
    }
  }
}

async function sectionOf(
  catalog: NoteCatalog,
  documentId: string,
  sections: readonly ParsedSection[],
  heading: string,
): Promise<string> {
  const wanted = headingSlug(heading);
  const section = sections.find(
    (item) =>
      headingSlug(item.title) === wanted || headingSlug(item.id) === wanted,
  );
  if (section === undefined) {
    return documentId;
  }
  return catalog.sectionNodeId(documentId, section);
}

function ensurePendingTarget(
  nodes: Map<string, NodeInput>,
  catalog: NoteCatalog,
  targetId: string,
  providerName: string,
  input: ExtractRelationshipsInput,
): void {
  if (nodes.has(targetId)) {
    return;
  }
  const entry = catalog.get(targetId);
  if (entry === undefined || !entry.pending) {
    return;
  }
  addNode(nodes, {
    id: entry.id,
    type: 'document',
    label: entry.title ?? entry.path ?? entry.id,
    aliases: [...entry.aliases],
    properties: { pending: true },
    provenance: [
      {
        origin: 'structural',
        provider: providerName,
        method: 'structural',
        documentId: input.documentId,
        chunkId: input.chunkId,
      },
    ],
  });
}

function addNode(nodes: Map<string, NodeInput>, node: NodeInput): void {
  const existing = nodes.get(node.id);
  if (existing !== undefined) {
    return;
  }
  nodes.set(node.id, normalizeNodeInput(node));
}

function mention(value: RelationshipMention): RelationshipMention {
  return value;
}

function isAllowed(
  type: string,
  allowed: readonly string[] | undefined,
): boolean {
  return allowed === undefined || allowed.includes(type);
}

export function structuralFragment(
  text: string,
  start: number,
  end: number,
): string {
  return text.slice(start, end);
}
