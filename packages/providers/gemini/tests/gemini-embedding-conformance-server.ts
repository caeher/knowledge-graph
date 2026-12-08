import type { ServerResponse } from 'node:http';

import type { EmbeddingTextKind } from '@caeher/knowledge-graph-contracts';

import type { TestHttpServer } from './test-http-server.js';
import { startTestHttpServer } from './test-http-server.js';

export const observedGeminiEmbeddingKinds: EmbeddingTextKind[] = [];

export const GEMINI_EMBEDDING_TEST_DIMENSIONS = 8;

function writeJson(
  response: ServerResponse,
  status: number,
  payload: unknown,
): void {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(payload));
}

function inferKind(taskType: string | undefined): EmbeddingTextKind {
  if (taskType === 'RETRIEVAL_QUERY') {
    return 'query';
  }
  return 'document';
}

function vectorForText(text: string): number[] {
  const values: number[] = [];
  for (let index = 0; index < GEMINI_EMBEDDING_TEST_DIMENSIONS; index += 1) {
    const code = text.charCodeAt(index % Math.max(text.length, 1)) ?? 0;
    values.push(((code + index * 23) % 251) / 125.5 - 1);
  }
  return values;
}

export async function startGeminiEmbeddingConformanceServer(): Promise<TestHttpServer> {
  observedGeminiEmbeddingKinds.length = 0;
  return startTestHttpServer((_request, response, body) => {
    let parsed: {
      requests?: readonly {
        content?: { parts?: readonly { text?: string }[] };
        taskType?: string;
      }[];
    };
    try {
      parsed = JSON.parse(body) as typeof parsed;
    } catch {
      writeJson(response, 400, { error: 'invalid json' });
      return;
    }

    const requests = parsed.requests ?? [];
    const embeddings = requests.map((row) => {
      const text = row.content?.parts?.[0]?.text ?? '';
      observedGeminiEmbeddingKinds.push(inferKind(row.taskType));
      return { values: vectorForText(text) };
    });

    writeJson(response, 200, { embeddings });
  });
}
