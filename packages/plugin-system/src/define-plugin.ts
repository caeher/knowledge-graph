import {
  KnowledgeGraphValidationError,
  type ValidationIssue,
} from '@caeher/knowledge-graph-contracts';
import semver from 'semver';

import type { Algorithms, PluginDefinition, QueryExtensions } from './types.js';

/** Comprueba nombre, versión y rangos, y conserva los tipos de sus extensiones. */
export function definePlugin<
  const TQuery extends QueryExtensions,
  const TAlgorithms extends Algorithms,
>(
  definition: PluginDefinition<TQuery, TAlgorithms>,
): PluginDefinition<TQuery, TAlgorithms> {
  const issues: ValidationIssue[] = [];
  const range = (path: string, value: string): void => {
    if (semver.validRange(value) === null) {
      issues.push({ path, reason: `"${value}" is not a version range.` });
    }
  };
  if (definition.name.trim() === '') {
    issues.push({ path: 'name', reason: 'Expected a non-empty string.' });
  }
  if (semver.valid(definition.version) === null) {
    issues.push({
      path: 'version',
      reason: `"${definition.version}" is not a semantic version.`,
    });
  }
  range('core', definition.core);
  for (const [name, value] of Object.entries(definition.dependencies ?? {})) {
    range(`dependencies.${name}`, value);
  }
  if (issues.length > 0) {
    throw new KnowledgeGraphValidationError(issues);
  }
  return Object.freeze({ ...definition });
}
