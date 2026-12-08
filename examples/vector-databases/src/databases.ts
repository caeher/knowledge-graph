import type { VectorStorageProvider } from '@caeher/knowledge-graph-contracts';
import { createChromaStorage } from '@caeher/knowledge-graph-storage-chroma';
import { createInMemoryVectorStorage } from '@caeher/knowledge-graph-storage-memory';
import { createPgVectorStorage } from '@caeher/knowledge-graph-storage-pgvector';
import { createQdrantStorage } from '@caeher/knowledge-graph-storage-qdrant';

export const DATABASES = {
  memory: () => createInMemoryVectorStorage(),
  pgvector: (url) => createPgVectorStorage({ connectionString: url }),
  qdrant: (url) => createQdrantStorage({ url }),
  chroma: (url) => createChromaStorage({ url }),
} satisfies Record<string, (url: string) => VectorStorageProvider>;

export type DatabaseName = keyof typeof DATABASES;

export const isDatabaseName = (value: string): value is DatabaseName =>
  Object.hasOwn(DATABASES, value);
