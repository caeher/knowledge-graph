import http from 'node:http';
import type { ServerResponse } from 'node:http';
import { gunzipSync } from 'node:zlib';

import {
  ENTITY_EXTRACTION_TYPES,
  isEntityExtractionType,
} from '@caeher/knowledge-graph-contracts';

import {
  KGE_ANALYTICS_RUN_PATH,
  KGE_COMMUNITY_DETECT_PATH,
  KGE_DESCRIPTOR_PATH,
  KGE_EMBEDDING_EMBED_PATH,
  KGE_ENTITY_EXTRACT_PATH,
  KGE_KEYWORD_EXTRACT_PATH,
  KGE_PROTOCOL_ID,
  KGE_PROTOCOL_VERSION,
  KGE_RELATIONSHIP_EXTRACT_PATH,
  type KgeOperation,
} from './protocol/constants.js';

export interface KgeReferenceServerOptions {
  readonly protocolVersion?: string | undefined;
  readonly serviceVersion?: string | undefined;
  readonly operations?: readonly KgeOperation[] | undefined;
  readonly embeddingDimensions?: number | undefined;
  readonly embeddingModel?: string | undefined;
}

export interface KgeReferenceServer {
  readonly origin: string;
  close(): Promise<void>;
}

const IMPLEMENTED_OPERATIONS: readonly KgeOperation[] = [
  'entities.extract',
  'keywords.extract',
  'embeddings.embed',
];
const DEFAULT_EMBEDDING_DIMENSIONS = 8;
const DEFAULT_EMBEDDING_MODEL = 'sentence-transformers/reference';

function writeJson(
  response: ServerResponse,
  status: number,
  payload: unknown,
): void {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body, 'utf8'),
  });
  response.end(body);
}

function readJsonBody(buffer: Buffer, encoding: string | undefined): unknown {
  const text =
    encoding === 'gzip'
      ? gunzipSync(buffer).toString('utf8')
      : buffer.toString('utf8');
  return JSON.parse(text) as unknown;
}

function vectorForText(text: string, dimensions: number): number[] {
  const values: number[] = [];
  for (let index = 0; index < dimensions; index += 1) {
    const code = text.charCodeAt(index % Math.max(text.length, 1)) ?? 0;
    values.push(((code * 3 + index * 11) % 251) / 125.5 - 1);
  }
  return values;
}

function extractReferenceEntities(text: string): {
  text: string;
  type: (typeof ENTITY_EXTRACTION_TYPES)[number];
  confidence: number;
  range: { start: number; end: number };
  method: 'rules';
  canonical: string;
}[] {
  const patterns: {
    regex: RegExp;
    type: (typeof ENTITY_EXTRACTION_TYPES)[number];
    canonical: string;
  }[] = [
    { regex: /\bMicrosoft\b/g, type: 'organization', canonical: 'Microsoft' },
    { regex: /\bOpenAI\b/g, type: 'organization', canonical: 'OpenAI' },
    { regex: /\bMadrid\b/g, type: 'location', canonical: 'Madrid' },
    {
      regex: /\bknowledge graph\b/gi,
      type: 'concept',
      canonical: 'knowledge graph',
    },
  ];
  const mentions: ReturnType<typeof extractReferenceEntities> = [];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern.regex)) {
      const start = match.index ?? 0;
      const surface = match[0];
      mentions.push({
        text: surface,
        type: pattern.type,
        confidence: 0.9,
        range: { start, end: start + surface.length },
        method: 'rules',
        canonical: pattern.canonical,
      });
    }
  }
  return mentions;
}

interface ReferenceKeyword {
  readonly canonical: string;
  readonly score: number;
  readonly method: 'yake';
  readonly appearances: {
    readonly surface: string;
    readonly range: { readonly start: number; readonly end: number };
  }[];
}

/** Puntúa por frecuencia y longitud: basta para probar el protocolo. */
function extractReferenceKeywords(
  source: string,
  maxKeywords: number,
  minScore: number,
): ReferenceKeyword[] {
  const terms = new Map<string, ReferenceKeyword['appearances']>();
  for (const match of source.matchAll(/[\p{L}\p{M}]{4,}/gu)) {
    const canonical = match[0].toLowerCase();
    const appearances = terms.get(canonical) ?? [];
    appearances.push({
      surface: match[0],
      range: { start: match.index, end: match.index + match[0].length },
    });
    terms.set(canonical, appearances);
  }
  return [...terms]
    .sort(
      ([left, leftItems], [right, rightItems]) =>
        rightItems.length - leftItems.length || right.length - left.length,
    )
    .map(([canonical, appearances], index) => ({
      canonical,
      score: Math.max(0.1, 1 - index * 0.08),
      method: 'yake' as const,
      appearances,
    }))
    .filter((keyword) => keyword.score >= minScore)
    .slice(0, maxKeywords);
}

/** Campos obligatorios que faltan o no son del tipo esperado. */
function missingFields(
  body: unknown,
  required: Readonly<Record<string, 'string' | 'array'>>,
): { readonly path: string; readonly reason: string }[] {
  const record =
    typeof body === 'object' && body !== null
      ? (body as Record<string, unknown>)
      : {};
  return Object.entries(required)
    .filter(([key, type]) =>
      type === 'array'
        ? !Array.isArray(record[key])
        : typeof record[key] !== 'string',
    )
    .map(([path, type]) => ({ path, reason: `Expected ${type}.` }));
}

export function startKgeReferenceServer(
  options: KgeReferenceServerOptions = {},
): Promise<KgeReferenceServer> {
  const protocolVersion = options.protocolVersion ?? KGE_PROTOCOL_VERSION;
  const serviceVersion = options.serviceVersion ?? '0.1.0-reference';
  const operations = options.operations ?? IMPLEMENTED_OPERATIONS;
  const embeddingDimensions =
    options.embeddingDimensions ?? DEFAULT_EMBEDDING_DIMENSIONS;
  const embeddingModel = options.embeddingModel ?? DEFAULT_EMBEDDING_MODEL;

  const descriptorPayload = {
    protocol: KGE_PROTOCOL_ID,
    protocolVersion,
    serviceVersion,
    operations,
    entity: {
      methods: ['rules'],
      allowedTypes: ENTITY_EXTRACTION_TYPES,
    },
    keyword: {
      methods: ['yake'],
      maxKeywords: 64,
    },
    embedding: {
      model: embeddingModel,
      dimensions: embeddingDimensions,
      normalization: 'none',
      maxBatchSize: 16,
    },
  };

  const server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk) => {
      chunks.push(chunk as Buffer);
    });
    request.on('end', () => {
      const bodyBuffer = Buffer.concat(chunks);
      const url = request.url ?? '/';
      const path = url.split('?')[0] ?? url;
      const contentEncoding = request.headers['content-encoding'];

      if (path === `/${KGE_DESCRIPTOR_PATH}` && request.method === 'GET') {
        writeJson(response, 200, descriptorPayload);
        return;
      }

      if (path === `/${KGE_RELATIONSHIP_EXTRACT_PATH}`) {
        writeJson(response, 501, {
          error: {
            code: 'unsupported_operation',
            message:
              'Reference server does not implement relationships.extract.',
          },
        });
        return;
      }

      if (path === `/${KGE_COMMUNITY_DETECT_PATH}`) {
        writeJson(response, 501, {
          error: {
            code: 'unsupported_operation',
            message: 'Reference server does not implement communities.detect.',
          },
        });
        return;
      }

      if (path === `/${KGE_ANALYTICS_RUN_PATH}`) {
        writeJson(response, 501, {
          error: {
            code: 'unsupported_operation',
            message: 'Reference server does not implement analytics.run.',
          },
        });
        return;
      }

      if (path === `/${KGE_ENTITY_EXTRACT_PATH}` && request.method === 'POST') {
        let parsed: {
          documentId?: string;
          chunkId?: string;
          text?: string;
          schema?: { allowedTypes?: readonly string[] };
        };
        try {
          parsed = readJsonBody(bodyBuffer, contentEncoding) as typeof parsed;
        } catch {
          writeJson(response, 400, {
            error: { code: 'validation_error', message: 'Invalid JSON body.' },
          });
          return;
        }
        const fields = missingFields(parsed, {
          documentId: 'string',
          chunkId: 'string',
          text: 'string',
        });
        if (fields.length > 0) {
          writeJson(response, 400, {
            error: {
              code: 'validation_error',
              message: 'Invalid request.',
              fields,
            },
          });
          return;
        }
        const text = parsed.text ?? '';
        const allowed = parsed.schema?.allowedTypes;
        let mentions = extractReferenceEntities(text);
        if (allowed !== undefined) {
          mentions = mentions.filter((mention) =>
            allowed.some(
              (type) => isEntityExtractionType(type) && type === mention.type,
            ),
          );
        }
        writeJson(response, 200, {
          documentId: parsed.documentId ?? 'unknown',
          chunkId: parsed.chunkId ?? 'unknown',
          mentions,
        });
        return;
      }

      if (
        path === `/${KGE_KEYWORD_EXTRACT_PATH}` &&
        request.method === 'POST'
      ) {
        let parsed: {
          documentId?: string;
          source?: string;
          language?: string;
          options?: { maxKeywords?: number; minScore?: number };
        };
        try {
          parsed = readJsonBody(bodyBuffer, contentEncoding) as typeof parsed;
        } catch {
          writeJson(response, 400, {
            error: { code: 'validation_error', message: 'Invalid JSON body.' },
          });
          return;
        }
        const fields = missingFields(parsed, {
          documentId: 'string',
          source: 'string',
        });
        if (fields.length > 0) {
          writeJson(response, 400, {
            error: {
              code: 'validation_error',
              message: 'Invalid request.',
              fields,
            },
          });
          return;
        }
        const maxKeywords = Math.min(parsed.options?.maxKeywords ?? 16, 64);
        const keywords = extractReferenceKeywords(
          parsed.source ?? '',
          maxKeywords,
          parsed.options?.minScore ?? 0,
        );
        writeJson(response, 200, {
          documentId: parsed.documentId ?? 'unknown',
          language: parsed.language ?? 'und',
          method: 'yake',
          keywords,
        });
        return;
      }

      if (
        path === `/${KGE_EMBEDDING_EMBED_PATH}` &&
        request.method === 'POST'
      ) {
        let parsed: {
          model?: string;
          items?: { text?: string; kind?: string }[];
        };
        try {
          parsed = readJsonBody(bodyBuffer, contentEncoding) as typeof parsed;
        } catch {
          writeJson(response, 400, {
            error: { code: 'validation_error', message: 'Invalid JSON body.' },
          });
          return;
        }
        const fields = missingFields(parsed, { items: 'array' });
        if (fields.length > 0) {
          writeJson(response, 400, {
            error: {
              code: 'validation_error',
              message: 'Invalid request.',
              fields,
            },
          });
          return;
        }
        const items = parsed.items ?? [];
        writeJson(response, 200, {
          model: parsed.model ?? embeddingModel,
          vectors: items.map((item) =>
            vectorForText(item.text ?? '', embeddingDimensions),
          ),
        });
        return;
      }

      writeJson(response, 404, {
        error: { code: 'not_found', message: `Unknown route ${path}.` },
      });
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        reject(new Error('Unable to bind reference HTTP server.'));
        return;
      }
      resolve({
        origin: `http://127.0.0.1:${String(address.port)}`,
        close: () =>
          new Promise((closeResolve, closeReject) => {
            server.close((error) => {
              if (error !== undefined) {
                closeReject(error);
                return;
              }
              closeResolve();
            });
          }),
      });
    });
  });
}
