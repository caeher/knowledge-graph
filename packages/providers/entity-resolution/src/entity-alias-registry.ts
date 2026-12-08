import type { EntityExtractionType } from '@caeher/knowledge-graph-contracts';
import { normalizeCanonicalKey } from '@caeher/knowledge-graph-graph-model';

import type { EntityResolutionDictionaryEntry } from './entity-resolution-types.js';

function registryKey(type: EntityExtractionType, surface: string): string {
  return `${type}\0${normalizeCanonicalKey(surface)}`;
}

/** Índice de alias declarados por el usuario hacia una forma canónica por tipo. */
export class EntityAliasRegistry {
  private readonly termToCanonical = new Map<string, string>();
  private readonly canonicalAliases = new Map<string, Set<string>>();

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
    const aliases = this.canonicalAliases.get(canonicalKey) ?? new Set();
    this.canonicalAliases.set(canonicalKey, aliases);
    for (const term of [entry.canonical, ...entry.aliases]) {
      aliases.add(term);
      this.termToCanonical.set(registryKey(entry.type, term), entry.canonical);
    }
  }

  lookupCanonical(
    type: EntityExtractionType,
    surface: string,
  ): string | undefined {
    return this.termToCanonical.get(registryKey(type, surface));
  }

  /** `undefined` si el diccionario no conoce ambos nombres. */
  sameCanonical(
    type: EntityExtractionType,
    left: string,
    right: string,
  ): boolean | undefined {
    const leftCanonical = this.lookupCanonical(type, left);
    const rightCanonical = this.lookupCanonical(type, right);
    return leftCanonical === undefined || rightCanonical === undefined
      ? undefined
      : normalizeCanonicalKey(leftCanonical) ===
          normalizeCanonicalKey(rightCanonical);
  }

  /** Alias tal como los escribió el usuario, incluida la forma canónica. */
  aliasesForCanonical(
    type: EntityExtractionType,
    canonical: string,
  ): readonly string[] {
    return [...(this.canonicalAliases.get(registryKey(type, canonical)) ?? [])];
  }
}
