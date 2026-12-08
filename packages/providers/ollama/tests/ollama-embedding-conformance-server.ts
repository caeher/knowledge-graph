import type { ServerResponse } from 'node:http';

import type { EmbeddingTextKind } from '@caeher/knowledge-graph-contracts';

import type { TestHttpServer } from './test-http-server.js';
import { startTestHttpServer } from './test-http-server.js';

export const observedOllamaEmbeddingKinds: EmbeddingTextKind[] = [];

export const OLLAMA_EMBEDDING_TEST_DIMENSIONS = 8;
export const OLLAMA_EMBEDDING_DOCUMENT_PREFIX = 'passage:';
export const OLLAMA_EMBEDDING_QUERY_PREFIX = 'query:';

function writeJson(
  response: ServerResponse,
  status: number,
  payload: unknown,
): void {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(payload));
}

function inferKind(text: string): EmbeddingTextKind {
  if (text.startsWith(OLLAMA_EMBEDDING_QUERY_PREFIX)) {
    return 'query';
  }
  return 'document';
}

function vectorForText(text: string): number[] {
  const values: number[] = [];
  for (let index = 0; index < OLLAMA_EMBEDDING_TEST_DIMENSIONS; index += 1) {
    const code = text.charCodeAt(index % Math.max(text.length, 1)) ?? 0;
    values.push(((code * 3 + index * 11) % 251) / 125.5 - 1);
  }
  return values;
}

export async function startOllamaEmbeddingConformanceServer(): Promise<TestHttpServer> {
  observedOllamaEmbeddingKinds.length = 0;
  return startTestHttpServer((request, response, body) => {
    const url = request.url ?? '';
    if (url.startsWith('/api/tags')) {
      writeJson(response, 200, {
        models: [{ name: 'nomic-embed-text:latest' }],
      });
      return;
    }

    if (!url.startsWith('/api/embed')) {
      writeJson(response, 404, { error: 'not found' });
      return;
    }

    let parsed: { model?: string; input?: readonly string[] };
    try {
      parsed = JSON.parse(body) as typeof parsed;
    } catch {
      writeJson(response, 400, { error: 'invalid json' });
      return;
    }

    const inputs = parsed.input ?? [];
    const embeddings = inputs.map((text) => {
      observedOllamaEmbeddingKinds.push(inferKind(text));
      return vectorForText(text);
    });

    writeJson(response, 200, {
      model: parsed.model ?? 'nomic-embed-text',
      embeddings,
    });
  });
}
