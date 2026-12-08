import type { ServerResponse } from 'node:http';

import type { EmbeddingTextKind } from '@caeher/knowledge-graph-contracts';

import type { TestHttpServer } from './test-http-server.js';
import { startTestHttpServer } from './test-http-server.js';

export const observedOpenAiEmbeddingKinds: EmbeddingTextKind[] = [];
export const observedOpenAiEmbeddingModels: string[] = [];

export const OPENAI_EMBEDDING_TEST_DIMENSIONS = 8;
export const OPENAI_EMBEDDING_DOCUMENT_PREFIX = 'doc:';
export const OPENAI_EMBEDDING_QUERY_PREFIX = 'query:';

function writeJson(
  response: ServerResponse,
  status: number,
  payload: unknown,
): void {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(payload));
}

function inferKind(text: string): EmbeddingTextKind {
  if (text.startsWith(OPENAI_EMBEDDING_QUERY_PREFIX)) {
    return 'query';
  }
  return 'document';
}

function vectorForText(text: string): number[] {
  const values: number[] = [];
  for (let index = 0; index < OPENAI_EMBEDDING_TEST_DIMENSIONS; index += 1) {
    const code = text.charCodeAt(index % Math.max(text.length, 1)) ?? 0;
    values.push(((code + index * 17) % 251) / 125.5 - 1);
  }
  return values;
}

export async function startOpenAiEmbeddingConformanceServer(): Promise<TestHttpServer> {
  observedOpenAiEmbeddingKinds.length = 0;
  observedOpenAiEmbeddingModels.length = 0;
  return startTestHttpServer((_request, response, body) => {
    let parsed: { model?: string; input?: readonly string[] };
    try {
      parsed = JSON.parse(body) as typeof parsed;
    } catch {
      writeJson(response, 400, { error: 'invalid json' });
      return;
    }

    if (parsed.model !== undefined) {
      observedOpenAiEmbeddingModels.push(parsed.model);
    }

    const inputs = parsed.input ?? [];
    const data = inputs.map((text, index) => {
      observedOpenAiEmbeddingKinds.push(inferKind(text));
      return { index, embedding: vectorForText(text) };
    });

    writeJson(response, 200, {
      model: parsed.model ?? 'recorded-embedding-model',
      data,
    });
  });
}
