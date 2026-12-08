import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const E2E_PACKAGE_ROOT = path.resolve(here, '..');

export const CORPUS_ROOT = path.join(E2E_PACKAGE_ROOT, 'corpus');

export const NOTES_AND_DOCUMENTS_GLOBS = [
  'notes/**/*.md',
  'documents/**/*.md',
] as const;

export const CODE_CORPUS_ROOT = path.join(CORPUS_ROOT, 'code');
