import type { ParsedSection } from '@caeher/knowledge-graph-contracts';
import { deriveNodeId } from '@caeher/knowledge-graph-graph-model';

import {
  headingSlug,
  normalizeNotePath,
  noteBasename,
  resolveRelativePath,
} from './note-path.js';

export interface NoteSectionRecord {
  readonly id: string;
  readonly nodeId: string;
  readonly title: string;
}

export interface NoteCatalogEntry {
  readonly id: string;
  readonly path?: string | undefined;
  readonly title?: string | undefined;
  readonly aliases: readonly string[];
  readonly pending: boolean;
  readonly sections: readonly NoteSectionRecord[];
}

export interface NoteCatalogRegistration {
  readonly id?: string | undefined;
  readonly path?: string | undefined;
  readonly title?: string | undefined;
  readonly aliases?: readonly string[] | undefined;
  readonly pending?: boolean | undefined;
  readonly sections?: readonly ParsedSection[] | undefined;
}

export interface MatchedNoteLink {
  readonly status: 'matched';
  readonly id: string;
  readonly pending: boolean;
  readonly sectionId?: string | undefined;
}

export interface AmbiguousNoteLink {
  readonly status: 'ambiguous';
  readonly target: string;
  readonly candidateIds: readonly string[];
}

export type NoteLinkResolution = MatchedNoteLink | AmbiguousNoteLink;

/**
 * Índice de notas por ruta, título y alias. Los enlaces a notas inexistentes
 * reutilizan el mismo id cuando la nota se crea después, sin reprocesar el resto.
 */
export class NoteCatalog {
  readonly #workspaceId: string;
  readonly #byId = new Map<string, NoteCatalogEntry>();
  readonly #pendingByKey = new Map<string, string>();

  constructor(workspaceId: string) {
    this.#workspaceId = workspaceId;
  }

  get workspaceId(): string {
    return this.#workspaceId;
  }

  get(id: string): NoteCatalogEntry | undefined {
    return this.#byId.get(id);
  }

  list(): readonly NoteCatalogEntry[] {
    return [...this.#byId.values()];
  }

  async register(
    registration: NoteCatalogRegistration,
  ): Promise<NoteCatalogEntry> {
    const title = registration.title?.trim() || undefined;
    const path = registration.path?.trim() || undefined;
    const aliases = uniqueNonEmpty(registration.aliases ?? []);
    const keys = lookupKeys({ path, title, aliases });
    const existing = this.#findUpgradeTarget(keys, registration.id);

    // Con id propio, la nota sustituye a la pendiente que esperaba su creación.
    if (existing !== undefined && registration.id !== undefined) {
      this.#byId.delete(existing.id);
    }
    const id =
      registration.id ??
      existing?.id ??
      (await deriveNodeId({
        workspaceId: this.#workspaceId,
        type: 'document',
        canonicalKey: keys[0] ?? 'untitled',
      }));

    const sections = await this.#sectionsFor(id, registration.sections ?? []);
    const pending = registration.pending ?? false;
    const entry: NoteCatalogEntry = {
      id,
      aliases,
      pending,
      sections,
      ...(path !== undefined ? { path } : {}),
      ...(title !== undefined ? { title } : {}),
    };

    this.#byId.set(id, entry);
    this.#reindexPending();
    return entry;
  }

  unregister(id: string): boolean {
    const removed = this.#byId.delete(id);
    this.#reindexPending();
    return removed;
  }

  async resolve(
    target: string,
    heading?: string | undefined,
    /** Ruta de la nota que enlaza, para los destinos relativos. */
    from?: string | undefined,
  ): Promise<NoteLinkResolution> {
    const trimmed = target.trim();
    if (trimmed === '' && heading !== undefined) {
      return {
        status: 'ambiguous',
        target: `#${heading}`,
        candidateIds: [],
      };
    }

    const key = normalizeNotePath(trimmed === '' ? (heading ?? '') : trimmed);
    const matches = this.#lookup(trimmed, from);
    if (matches.length > 1) {
      return {
        status: 'ambiguous',
        target: trimmed,
        candidateIds: matches.map((entry) => entry.id).sort(),
      };
    }

    const matched = matches[0];
    if (matched !== undefined) {
      return this.#withHeading(matched, heading);
    }

    const pendingId =
      this.#pendingByKey.get(key) ??
      (await deriveNodeId({
        workspaceId: this.#workspaceId,
        type: 'document',
        canonicalKey: key || 'untitled',
      }));
    const pending = this.#byId.get(pendingId) ?? {
      id: pendingId,
      aliases: [],
      pending: true,
      sections: [],
      title: trimmed || undefined,
    };
    this.#byId.set(pendingId, pending);
    this.#pendingByKey.set(key, pendingId);
    return { status: 'matched', id: pendingId, pending: true };
  }

  async sectionNodeId(
    documentId: string,
    section: Pick<ParsedSection, 'id' | 'title'>,
  ): Promise<string> {
    return deriveNodeId({
      workspaceId: this.#workspaceId,
      type: 'section',
      canonicalKey: `${documentId}:${section.id}`,
    });
  }

  async tagNodeId(path: string): Promise<string> {
    return deriveNodeId({
      workspaceId: this.#workspaceId,
      type: 'tag',
      canonicalKey: path,
    });
  }

  #findUpgradeTarget(
    keys: readonly string[],
    explicitId: string | undefined,
  ): NoteCatalogEntry | undefined {
    if (explicitId !== undefined) {
      const byId = this.#byId.get(explicitId);
      if (byId !== undefined) {
        return byId;
      }
    }
    const pending = keys
      .map((key) => this.#pendingByKey.get(key))
      .map((id) => (id === undefined ? undefined : this.#byId.get(id)))
      .filter((entry): entry is NoteCatalogEntry => entry?.pending === true);
    const unique = uniqueById(pending);
    return unique.length === 1 ? unique[0] : undefined;
  }

  #lookup(target: string, from: string | undefined): NoteCatalogEntry[] {
    const relative =
      from === undefined ? undefined : resolveRelativePath(target, from);
    if (relative !== undefined) {
      const key = normalizeNotePath(relative);
      const matches = [...this.#byId.values()].filter(
        (entry) =>
          entry.path !== undefined && normalizeNotePath(entry.path) === key,
      );
      if (matches.length > 0) {
        return matches;
      }
    }
    const pathKey = normalizeNotePath(target);
    const baseKey = noteBasename(target);
    const byPath = [...this.#byId.values()].filter(
      (entry) =>
        entry.path !== undefined && normalizeNotePath(entry.path) === pathKey,
    );
    if (byPath.length === 1) {
      return byPath;
    }
    if (byPath.length > 1) {
      return byPath;
    }

    const byFile = [...this.#byId.values()].filter(
      (entry) =>
        entry.path !== undefined && noteBasename(entry.path) === baseKey,
    );
    if (byFile.length === 1) {
      return byFile;
    }
    if (byFile.length > 1) {
      return byFile;
    }

    const byTitle = [...this.#byId.values()].filter(
      (entry) =>
        entry.title !== undefined && normalizeNotePath(entry.title) === pathKey,
    );
    if (byTitle.length === 1) {
      return byTitle;
    }
    if (byTitle.length > 1) {
      return byTitle;
    }

    const byAlias = [...this.#byId.values()].filter((entry) =>
      entry.aliases.some((alias) => normalizeNotePath(alias) === pathKey),
    );
    return byAlias;
  }

  #withHeading(
    entry: NoteCatalogEntry,
    heading: string | undefined,
  ): MatchedNoteLink {
    if (heading === undefined || heading.trim() === '') {
      return { status: 'matched', id: entry.id, pending: entry.pending };
    }
    const wanted = headingSlug(heading);
    const section = entry.sections.find(
      (item) =>
        headingSlug(item.title) === wanted || headingSlug(item.id) === wanted,
    );
    if (section === undefined) {
      return { status: 'matched', id: entry.id, pending: entry.pending };
    }
    return {
      status: 'matched',
      id: section.nodeId,
      pending: entry.pending,
      sectionId: section.id,
    };
  }

  async #sectionsFor(
    documentId: string,
    sections: readonly ParsedSection[],
  ): Promise<readonly NoteSectionRecord[]> {
    const records: NoteSectionRecord[] = [];
    for (const section of sections) {
      records.push({
        id: section.id,
        title: section.title,
        nodeId: await this.sectionNodeId(documentId, section),
      });
    }
    return records;
  }

  #reindexPending(): void {
    this.#pendingByKey.clear();
    for (const entry of this.#byId.values()) {
      if (!entry.pending) {
        continue;
      }
      for (const key of lookupKeys(entry)) {
        this.#pendingByKey.set(key, entry.id);
      }
    }
  }
}

function lookupKeys(entry: {
  readonly path?: string | undefined;
  readonly title?: string | undefined;
  readonly aliases?: readonly string[] | undefined;
}): readonly string[] {
  const keys: string[] = [];
  if (entry.path !== undefined) {
    keys.push(normalizeNotePath(entry.path), noteBasename(entry.path));
  }
  if (entry.title !== undefined) {
    keys.push(normalizeNotePath(entry.title));
  }
  for (const alias of entry.aliases ?? []) {
    keys.push(normalizeNotePath(alias));
  }
  return [...new Set(keys.filter((key) => key.length > 0))];
}

function uniqueNonEmpty(values: readonly string[]): readonly string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function uniqueById(entries: readonly NoteCatalogEntry[]): NoteCatalogEntry[] {
  const seen = new Set<string>();
  const unique: NoteCatalogEntry[] = [];
  for (const entry of entries) {
    if (seen.has(entry.id)) {
      continue;
    }
    seen.add(entry.id);
    unique.push(entry);
  }
  return unique;
}
