import { KnowledgeGraphValidationError } from '@caeher/knowledge-graph-contracts';

import type { IngestEvent, UploadedDocument } from '@/lib/api-types';
import { explainError } from '@/server/explain-error';
import { exclusive, ingestDocuments } from '@/server/graph';
import { handle, readJson } from '@/server/http';
import { sampleDocuments } from '@/server/sample';

function readDocuments(value: unknown): UploadedDocument[] {
  const valid =
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (item: Partial<UploadedDocument> | null) =>
        typeof item?.name === 'string' &&
        item.name !== '' &&
        typeof item.mimeType === 'string' &&
        typeof item.content === 'string',
    );
  if (!valid) {
    throw new KnowledgeGraphValidationError([
      { path: 'documents', reason: 'Elija al menos un archivo con texto.' },
    ]);
  }
  return value as UploadedDocument[];
}

/** Responde con una línea JSON por evento para mostrar el avance de cada etapa. */
export const POST = handle(async (request) => {
  const body = await readJson(request);
  const documents =
    body['sample'] === true
      ? sampleDocuments()
      : readDocuments(body['documents']);
  const encoder = new TextEncoder();
  const abort = new AbortController();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: IngestEvent): void => {
        if (!abort.signal.aborted) {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        }
      };
      try {
        await exclusive(async ({ graph }) => {
          const { ingest, build } = await ingestDocuments(
            graph,
            documents,
            (progress) => {
              send({
                type: 'progress',
                stage: progress.stageId,
                done: progress.computed + progress.reused + progress.skipped,
                failed: progress.failed,
              });
            },
            abort.signal,
          );
          for (const entry of ingest.entries) {
            if (entry.status === 'failed' || entry.status === 'skipped') {
              send({
                type: 'warning',
                problem: {
                  title: `No se importó ${entry.origin.relativePath ?? entry.origin.uri}`,
                  detail: entry.reason ?? 'El documento no se pudo leer.',
                },
              });
            }
          }
          if (build.status !== 'completed') {
            send({
              type: 'warning',
              problem: {
                title: 'El proceso terminó con avisos',
                detail:
                  'Algunas etapas fallaron y el grafo puede estar incompleto.',
                hint: 'Compruebe el estado de los providers en «Configuración».',
              },
            });
          }
          send({
            type: 'done',
            documents: ingest.ingested + ingest.updated,
            unchanged: ingest.unchanged,
          });
        });
      } catch (error) {
        send({ type: 'error', problem: explainError(error) });
      }
      if (!abort.signal.aborted) {
        controller.close();
      }
    },
    cancel() {
      abort.abort();
    },
  });
  return new Response(stream, {
    headers: {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
});
