import {
  createSecretRef,
  KnowledgeGraphConfigurationError,
  type EmbeddingProvider,
  type GraphStorageProvider,
  type LlmProvider,
  type SecretRef,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';

import type {
  CatalogOption,
  CatalogSection,
  PlaygroundConfig,
} from '@/lib/api-types';

import { createLocalEmbeddingProvider } from './local-embedding';

interface Entry<T> {
  readonly label: string;
  readonly description: string;
  /** Las claves y direcciones solo se leen del entorno del servidor. */
  readonly env: readonly string[];
  readonly defaultModel?: string;
  /** `undefined` usa lo que trae la librería o desactiva la función. */
  create(model: string): Promise<T | undefined>;
}

const env = (name: string): string | undefined =>
  process.env[name]?.trim() || undefined;

const secret = (name: string): SecretRef =>
  createSecretRef(name, () => env(name) ?? '');

const baseUrl = (name: string): { baseUrl?: string } => {
  const value = env(name);
  return value === undefined ? {} : { baseUrl: value };
};

const graphStorage: Record<string, Entry<GraphStorageProvider>> = {
  memory: {
    label: 'Memoria',
    description: 'Sin instalación. Se pierde al reiniciar el servidor.',
    env: [],
    create: () => Promise.resolve(undefined),
  },
  sqlite: {
    label: 'SQLite',
    description: 'Archivo en el equipo del servidor.',
    env: [],
    async create() {
      const { createSqliteGraphStorage } =
        await import('@caeher/knowledge-graph-storage-sqlite');
      return createSqliteGraphStorage({
        path: env('SQLITE_PATH') ?? 'playground.sqlite',
      });
    },
  },
  postgres: {
    label: 'PostgreSQL',
    description: 'Base de datos relacional.',
    env: ['DATABASE_URL'],
    async create() {
      const { createPostgresGraphStorage } =
        await import('@caeher/knowledge-graph-storage-postgres');
      return createPostgresGraphStorage({
        connectionString: env('DATABASE_URL'),
      });
    },
  },
  neo4j: {
    label: 'Neo4j',
    description: 'Base de datos de grafos.',
    env: ['NEO4J_URI', 'NEO4J_USERNAME', 'NEO4J_PASSWORD'],
    async create() {
      const { createNeo4jGraphStorage } =
        await import('@caeher/knowledge-graph-storage-neo4j');
      return createNeo4jGraphStorage({
        uri: env('NEO4J_URI'),
        username: env('NEO4J_USERNAME'),
        password: env('NEO4J_PASSWORD'),
      });
    },
  },
};

const vectorStorage: Record<string, Entry<VectorStorageProvider>> = {
  memory: {
    label: 'Memoria',
    description: 'Sin instalación. Se pierde al reiniciar el servidor.',
    env: [],
    create: () => Promise.resolve(undefined),
  },
  pgvector: {
    label: 'pgvector',
    description: 'PostgreSQL con la extensión pgvector.',
    env: ['DATABASE_URL'],
    async create() {
      const { createPgVectorStorage } =
        await import('@caeher/knowledge-graph-storage-pgvector');
      return createPgVectorStorage({ connectionString: env('DATABASE_URL') });
    },
  },
  qdrant: {
    label: 'Qdrant',
    description: 'Base de datos vectorial.',
    env: ['QDRANT_URL'],
    async create() {
      const { createQdrantStorage } =
        await import('@caeher/knowledge-graph-storage-qdrant');
      return createQdrantStorage({
        url: env('QDRANT_URL')!,
        ...(env('QDRANT_API_KEY') === undefined
          ? {}
          : { apiKey: secret('QDRANT_API_KEY') }),
      });
    },
  },
  chroma: {
    label: 'Chroma',
    description: 'Base de datos vectorial.',
    env: ['CHROMA_URL'],
    async create() {
      const { createChromaStorage } =
        await import('@caeher/knowledge-graph-storage-chroma');
      return createChromaStorage({
        url: env('CHROMA_URL')!,
        ...(env('CHROMA_API_KEY') === undefined
          ? {}
          : { apiKey: secret('CHROMA_API_KEY') }),
      });
    },
  },
};

const llm: Record<string, Entry<LlmProvider>> = {
  none: {
    label: 'Ninguno',
    description: 'Extrae nombres propios y enlaces con reglas locales.',
    env: [],
    create: () => Promise.resolve(undefined),
  },
  anthropic: {
    label: 'Anthropic',
    description: 'Envía el texto de los documentos a la API de Anthropic.',
    env: ['ANTHROPIC_API_KEY'],
    defaultModel: 'claude-opus-5-5',
    async create(model) {
      const { createAnthropicLlmProvider } =
        await import('@caeher/knowledge-graph-provider-anthropic');
      return createAnthropicLlmProvider({
        apiKey: secret('ANTHROPIC_API_KEY'),
        defaultModel: model,
      });
    },
  },
  openai: {
    label: 'OpenAI o compatible',
    description: 'Envía el texto a OpenAI o a OPENAI_BASE_URL.',
    env: ['OPENAI_API_KEY'],
    defaultModel: 'gpt-4.1-mini',
    async create(model) {
      const { createOpenAiCompatibleLlmProvider } =
        await import('@caeher/knowledge-graph-provider-openai');
      return createOpenAiCompatibleLlmProvider({
        apiKey: secret('OPENAI_API_KEY'),
        ...baseUrl('OPENAI_BASE_URL'),
        defaultModel: model,
      });
    },
  },
  gemini: {
    label: 'Gemini',
    description: 'Envía el texto de los documentos a la API de Google.',
    env: ['GEMINI_API_KEY'],
    defaultModel: 'gemini-2.5-flash',
    async create(model) {
      const { createGeminiLlmProvider } =
        await import('@caeher/knowledge-graph-provider-gemini');
      return createGeminiLlmProvider({
        apiKey: secret('GEMINI_API_KEY'),
        defaultModel: model,
      });
    },
  },
  ollama: {
    label: 'Ollama',
    description: 'Modelo local, en OLLAMA_BASE_URL o en el puerto habitual.',
    env: [],
    defaultModel: 'llama3.2',
    async create(model) {
      const { createOllamaLlmProvider } =
        await import('@caeher/knowledge-graph-provider-ollama');
      return createOllamaLlmProvider({
        ...baseUrl('OLLAMA_BASE_URL'),
        defaultModel: model,
        verifyModelAvailability: true,
      });
    },
  },
};

const embedding: Record<string, Entry<EmbeddingProvider>> = {
  local: {
    label: 'Local, por fragmentos de palabra',
    description: 'Sin modelo: acerca textos con palabras parecidas.',
    env: [],
    create: () => Promise.resolve(createLocalEmbeddingProvider()),
  },
  openai: {
    label: 'OpenAI',
    description: 'text-embedding-3-small.',
    env: ['OPENAI_API_KEY'],
    async create() {
      const { createOpenAiCompatibleEmbeddingProvider } =
        await import('@caeher/knowledge-graph-provider-openai');
      return createOpenAiCompatibleEmbeddingProvider({
        apiKey: secret('OPENAI_API_KEY'),
        ...baseUrl('OPENAI_BASE_URL'),
        embeddingVectorSpace: {
          model: 'text-embedding-3-small',
          dimensions: 1536,
          normalization: 'unit',
        },
      });
    },
  },
  gemini: {
    label: 'Gemini',
    description: 'gemini-embedding-001.',
    env: ['GEMINI_API_KEY'],
    async create() {
      const { createGeminiEmbeddingProvider } =
        await import('@caeher/knowledge-graph-provider-gemini');
      return createGeminiEmbeddingProvider({
        apiKey: secret('GEMINI_API_KEY'),
        embeddingVectorSpace: {
          model: 'gemini-embedding-001',
          dimensions: 3072,
          normalization: 'unit',
        },
      });
    },
  },
  ollama: {
    label: 'Ollama',
    description: 'nomic-embed-text, en local.',
    env: [],
    async create() {
      const { createOllamaEmbeddingProvider } =
        await import('@caeher/knowledge-graph-provider-ollama');
      return createOllamaEmbeddingProvider({
        ...baseUrl('OLLAMA_BASE_URL'),
        embeddingVectorSpace: {
          model: 'nomic-embed-text',
          dimensions: 768,
          normalization: 'none',
        },
        verifyModelAvailability: true,
      });
    },
  },
};

const CATALOG = { graphStorage, vectorStorage, llm, embedding };

export const DEFAULT_CONFIG: PlaygroundConfig = {
  graphStorage: 'memory',
  vectorStorage: 'memory',
  llm: 'none',
  llmModel: '',
  embedding: 'local',
};

const missing = (entry: Entry<unknown>): string[] =>
  entry.env.filter((name) => env(name) === undefined);

/** Opciones para la interfaz: dice qué variables faltan, nunca cuánto valen. */
export function describeCatalog(): Record<
  CatalogSection,
  readonly CatalogOption[]
> {
  const describe = (section: Record<string, Entry<unknown>>): CatalogOption[] =>
    Object.entries(section).map(([id, entry]) => ({
      id,
      label: entry.label,
      description: entry.description,
      missing: missing(entry),
      ...(entry.defaultModel === undefined
        ? {}
        : { defaultModel: entry.defaultModel }),
    }));
  return {
    graphStorage: describe(graphStorage),
    vectorStorage: describe(vectorStorage),
    llm: describe(llm),
    embedding: describe(embedding),
  };
}

function pick<T>(
  section: CatalogSection,
  entries: Record<string, Entry<T>>,
  id: string,
): Entry<T> {
  const entry = Object.hasOwn(entries, id) ? entries[id] : undefined;
  if (entry === undefined) {
    throw new KnowledgeGraphConfigurationError(
      `La opción «${id}» no existe en ${section}.`,
    );
  }
  const absent = missing(entry);
  if (absent.length > 0) {
    throw new KnowledgeGraphConfigurationError(
      `${entry.label} necesita ${absent.join(', ')} en el entorno del servidor.`,
    );
  }
  return entry;
}

export async function createConfiguredProviders(config: PlaygroundConfig) {
  const model = pick('llm', CATALOG.llm, config.llm);
  return {
    graphStorage: await pick(
      'graphStorage',
      CATALOG.graphStorage,
      config.graphStorage,
    ).create(''),
    vectorStorage: await pick(
      'vectorStorage',
      CATALOG.vectorStorage,
      config.vectorStorage,
    ).create(''),
    embedding: await pick(
      'embedding',
      CATALOG.embedding,
      config.embedding,
    ).create(''),
    llm: await model.create(config.llmModel || (model.defaultModel ?? '')),
  };
}
