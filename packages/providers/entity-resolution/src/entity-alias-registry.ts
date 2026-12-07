import type { EntityExtractionType } from '@knowledge-graph/contracts';
import { normalizeCanonicalKey } from '@knowledge-graph/graph-model';

import type { EntityResolutionDictionaryEntry } from './entity-resolution-types.js';

function registryKey(type: EntityExtractionType, surface: string): string {
  return `${type}\0${normalizeCanonicalKey(surface)}`;
}

/**
 * Índice de alias declarados por el usuario hacia una forma canónica por tipo.
 */
export class EntityAliasRegistry {
  private readonly termToCanonical = new Map<string, string>();
  private readonly canonicalAliases = new Map<string, ReadonlySet<string>>();

  static fromDictionary(
    entries: readonly EntityResolutionDictionaryEntry[],
  ): EntityAliasRegistry {
    const registry = new EntityAliasRegistry();
    for (const entry of entries) {
      registry.registerEntry(entry);
    }
    return registry;
  }

  registerEntry(entry: EntityResolutionDictionaryEntry): void {
    const canonicalKey = registryKey(entry.type, entry.canonical);
    this.canonicalAliases.set(
      canonicalKey,
      new Set(entry.aliases.map((alias) => normalizeCanonicalKey(alias))),
    );
    for (const alias of entry.aliases) {
      this.termToCanonical.set(registryKey(entry.type, alias), entry.canonical);
    }
    this.termToCanonical.set(canonicalKey, entry.canonical);
  }

  lookupCanonical(
    type: EntityExtractionType,
    surface: string,
  ): string | undefined {
    return this.termToCanonical.get(registryKey(type, surface));
  }

  sameCanonical(
    type: EntityExtractionType,
    left: string,
    right: string,
  ): boolean {
    const leftCanonical = this.lookupCanonical(type, left);
    const rightCanonical = this.lookupCanonical(type, right);
    if (leftCanonical === undefined || rightCanonical === undefined) {
      return false;
    }
    return (
      normalizeCanonicalKey(leftCanonical) ===
      normalizeCanonicalKey(rightCanonical)
    );
  }

  aliasesForCanonical(
    type: EntityExtractionType,
    canonical: string,
  ): readonly string[] {
    const stored = this.canonicalAliases.get(registryKey(type, canonical));
    if (stored === undefined) {
      return [];
    }
    return [...stored].sort();
  }
}
