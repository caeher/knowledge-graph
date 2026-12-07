import type { ServerResponse } from 'node:http';

import type { TestHttpServer } from './test-http-server.js';
import { startTestHttpServer } from './test-http-server.js';

export const observedGeminiModels: string[] = [];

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

function readModelFromUrl(url: string): string | undefined {
  const match = /\/models\/([^:/]+):/.exec(url);
  if (match === null) {
    return undefined;
  }
  return decodeURIComponent(match[1] ?? '');
}

export async function startGeminiConformanceServer(): Promise<TestHttpServer> {
  observedGeminiModels.length = 0;
  return startTestHttpServer((request, response, body) => {
    const url = request.url ?? '/';
    const modelFromUrl = readModelFromUrl(url);
    if (modelFromUrl !== undefined) {
      observedGeminiModels.push(modelFromUrl);
    }

    let parsed: {
      generationConfig?: {
        responseJsonSchema?: unknown;
        responseMimeType?: string;
      };
      systemInstruction?: { parts?: readonly { text?: string }[] };
    };
    try {
      parsed = JSON.parse(body) as typeof parsed;
    } catch {
      writeJson(response, 400, { error: 'invalid json' });
      return;
    }

    const isStream = url.includes('streamGenerateContent');
    const isStructured =
      parsed.generationConfig?.responseJsonSchema !== undefined ||
      parsed.generationConfig?.responseMimeType === 'application/json';
    const isInstructions =
      parsed.generationConfig?.responseMimeType === 'application/json' &&
      parsed.generationConfig.responseJsonSchema === undefined &&
      (parsed.systemInstruction?.parts?.[0]?.text ?? '').includes(
        'Respond with a single JSON object',
      );

    if (isStream) {
      writeSse(response, 200, [
        'data: {"candidates":[{"content":{"parts":[{"text":"stream"}]}}]}',
        'data: {"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":""}]}}],"usageMetadata":{"promptTokenCount":4,"candidatesTokenCount":1,"totalTokenCount":5}}',
      ]);
      return;
    }

    if (isStructured && isInstructions) {
      writeJson(response, 200, {
        candidates: [
          {
            content: { parts: [{ text: '{"city":"Madrid"}' }] },
            finishReason: 'STOP',
          },
        ],
        usageMetadata: {
          promptTokenCount: 6,
          candidatesTokenCount: 3,
          totalTokenCount: 9,
        },
      });
      return;
    }

    if (isStructured) {
      writeJson(response, 200, {
        candidates: [
          {
            content: { parts: [{ text: '{"answer":42}' }] },
            finishReason: 'STOP',
          },
        ],
        usageMetadata: {
          promptTokenCount: 8,
          candidatesTokenCount: 4,
          totalTokenCount: 12,
        },
      });
      return;
    }

    writeJson(response, 200, {
      candidates: [
        {
          content: {
            parts: [{ text: `ok:${modelFromUrl ?? 'missing-model'}` }],
          },
          finishReason: 'STOP',
        },
      ],
      usageMetadata: {
        promptTokenCount: 3,
        candidatesTokenCount: 2,
        totalTokenCount: 5,
      },
    });
  });
}
