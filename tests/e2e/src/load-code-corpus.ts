import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import type { ParseCodeFileInput } from '@caeher/knowledge-graph-contracts';

import { CODE_CORPUS_ROOT } from './corpus-paths.js';

export async function loadCodeCorpusFiles(): Promise<{
  readonly files: readonly ParseCodeFileInput[];
  readonly tsconfig: string;
}> {
  const srcRoot = path.join(CODE_CORPUS_ROOT, 'src');
  const files: ParseCodeFileInput[] = [];
  const entries = await readdir(srcRoot, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile()) {
      continue;
    }
    const absolute = path.join(srcRoot, entry.name);
    files.push({
      path: `src/${entry.name}`,
      content: await readFile(absolute, 'utf8'),
    });
  }
  return {
    files,
    tsconfig: await readFile(
      path.join(CODE_CORPUS_ROOT, 'tsconfig.json'),
      'utf8',
    ),
  };
}
