import type { ServerResponse } from 'node:http';

import type { TestHttpServer } from './test-http-server.js';
import { startTestHttpServer } from './test-http-server.js';

export const ollamaAvailableModels = new Set<string>([
  'default-model',
  'conformance-override-model',
]);
export const observedOllamaModels: string[] = [];

function writeJson(
  response: ServerResponse,
  status: number,
  payload: unknown,
): void {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(payload));
}

export async function startOllamaConformanceServer(): Promise<TestHttpServer> {
  ollamaAvailableModels.clear();
  ollamaAvailableModels.add('default-model');
  ollamaAvailableModels.add('conformance-override-model');
  observedOllamaModels.length = 0;

  return startTestHttpServer((request, response, body) => {
    const url = request.url ?? '/';
    if (url.startsWith('/api/tags')) {
      writeJson(response, 200, {
        models: [...ollamaAvailableModels].map((name) => ({ name })),
      });
      return;
    }

    if (!url.startsWith('/api/chat')) {
      response.writeHead(404);
      response.end();
      return;
    }

    let parsed: {
      model?: string;
      stream?: boolean;
      format?: unknown;
      messages?: readonly { content?: string; role?: string }[];
    };
    try {
      parsed = JSON.parse(body) as typeof parsed;
    } catch {
      writeJson(response, 400, { error: 'invalid json' });
      return;
    }

    if (parsed.model !== undefined) {
      observedOllamaModels.push(parsed.model);
      ollamaAvailableModels.add(parsed.model);
    }

    const isStructured = parsed.format !== undefined;
    const isStream = parsed.stream === true;
    const isInstructions =
      parsed.format === 'json' &&
      (parsed.messages?.[0]?.content ?? '').includes(
        'Respond with a single JSON object',
      );

    if (isStream) {
      response.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
      response.write(
        `${JSON.stringify({
          message: { role: 'assistant', content: 'stream' },
          done: false,
        })}\n`,
      );
      response.end(
        `${JSON.stringify({
          message: { role: 'assistant', content: '' },
          done: true,
          done_reason: 'stop',
          prompt_eval_count: 4,
          eval_count: 1,
        })}\n`,
      );
      return;
    }

    if (isStructured && isInstructions) {
      writeJson(response, 200, {
        message: { role: 'assistant', content: '{"city":"Madrid"}' },
        done: true,
        done_reason: 'stop',
        prompt_eval_count: 6,
        eval_count: 3,
      });
      return;
    }

    if (isStructured) {
      writeJson(response, 200, {
        message: { role: 'assistant', content: '{"answer":42}' },
        done: true,
        done_reason: 'stop',
        prompt_eval_count: 8,
        eval_count: 4,
      });
      return;
    }

    writeJson(response, 200, {
      message: {
        role: 'assistant',
        content: `ok:${parsed.model ?? 'missing-model'}`,
      },
      done: true,
      done_reason: 'stop',
      prompt_eval_count: 3,
      eval_count: 2,
    });
  });
}
