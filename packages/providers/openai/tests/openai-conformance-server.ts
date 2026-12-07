import type { ServerResponse } from 'node:http';

import type { TestHttpServer } from './test-http-server.js';
import { startTestHttpServer } from './test-http-server.js';

export const observedOpenAiModels: string[] = [];

function writeJson(
  response: ServerResponse,
  status: number,
  payload: unknown,
): void {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(payload));
}

function writeSse(
  response: ServerResponse,
  status: number,
  lines: readonly string[],
): void {
  response.writeHead(status, {
    'Content-Type': 'text/event-stream',
  });
  for (const line of lines) {
    response.write(`${line}\n`);
  }
  response.end();
}

export async function startOpenAiConformanceServer(): Promise<TestHttpServer> {
  observedOpenAiModels.length = 0;
  return startTestHttpServer((_request, response, body) => {
    let parsed: {
      model?: string;
      stream?: boolean;
      response_format?: { type?: string };
      messages?: readonly { content?: string }[];
    };
    try {
      parsed = JSON.parse(body) as typeof parsed;
    } catch {
      writeJson(response, 400, { error: 'invalid json' });
      return;
    }

    if (parsed.model !== undefined) {
      observedOpenAiModels.push(parsed.model);
    }

    const isStructured =
      parsed.response_format?.type === 'json_schema' ||
      parsed.response_format?.type === 'json_object';
    const isStream = parsed.stream === true;
    const isInstructions =
      parsed.response_format?.type === 'json_object' &&
      (parsed.messages?.[0]?.content ?? '').includes(
        'Respond with a single JSON object',
      );

    if (isStream) {
      writeSse(response, 200, [
        'data: {"choices":[{"delta":{"content":"stream"},"index":0}]}',
        'data: {"choices":[{"finish_reason":"stop","index":0}],"usage":{"prompt_tokens":4,"completion_tokens":1,"total_tokens":5}}',
        'data: [DONE]',
      ]);
      return;
    }

    if (isStructured && isInstructions) {
      writeJson(response, 200, {
        choices: [
          {
            message: { role: 'assistant', content: '{"city":"Madrid"}' },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 6, completion_tokens: 3, total_tokens: 9 },
      });
      return;
    }

    if (isStructured) {
      writeJson(response, 200, {
        choices: [
          {
            message: { role: 'assistant', content: '{"answer":42}' },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 8, completion_tokens: 4, total_tokens: 12 },
      });
      return;
    }

    writeJson(response, 200, {
      choices: [
        {
          message: {
            role: 'assistant',
            content: `ok:${parsed.model ?? 'missing-model'}`,
          },
          finish_reason: 'stop',
        },
      ],
      usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
    });
  });
}
