import type { ServerResponse } from 'node:http';

import type { TestHttpServer } from './test-http-server.js';
import { startTestHttpServer } from './test-http-server.js';

export const observedAnthropicModels: string[] = [];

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

export async function startAnthropicConformanceServer(): Promise<TestHttpServer> {
  observedAnthropicModels.length = 0;
  return startTestHttpServer((_request, response, body) => {
    let parsed: {
      model?: string;
      stream?: boolean;
      output_config?: { format?: { type?: string } };
      system?: string;
    };
    try {
      parsed = JSON.parse(body) as typeof parsed;
    } catch {
      writeJson(response, 400, { error: 'invalid json' });
      return;
    }

    if (parsed.model !== undefined) {
      observedAnthropicModels.push(parsed.model);
    }

    const isStructured = parsed.output_config?.format?.type === 'json_schema';
    const isStream = parsed.stream === true;
    const isInstructions =
      parsed.system?.includes('Respond with a single JSON object') === true &&
      parsed.output_config === undefined;

    if (isStream) {
      writeSse(response, 200, [
        'event: message_start',
        'data: {"type":"message_start","message":{"usage":{"input_tokens":4}}}',
        'event: content_block_delta',
        'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"stream"}}',
        'event: message_delta',
        'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":1}}',
        'event: message_stop',
        'data: {"type":"message_stop"}',
      ]);
      return;
    }

    if (isInstructions) {
      writeJson(response, 200, {
        content: [{ type: 'text', text: '{"city":"Madrid"}' }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 6, output_tokens: 3 },
      });
      return;
    }

    if (isStructured) {
      writeJson(response, 200, {
        content: [{ type: 'text', text: '{"answer":42}' }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 8, output_tokens: 4 },
      });
      return;
    }

    writeJson(response, 200, {
      content: [
        {
          type: 'text',
          text: `ok:${parsed.model ?? 'missing-model'}`,
        },
      ],
      stop_reason: 'end_turn',
      usage: { input_tokens: 3, output_tokens: 2 },
    });
  });
}
