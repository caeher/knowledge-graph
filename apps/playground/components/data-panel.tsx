'use client';

import { useState } from 'react';

import { ApiError, ingest, send } from '@/lib/api';
import type { ApiProblem, UploadedDocument } from '@/lib/api-types';
import {
  DOCUMENT_ACCEPT,
  GRAPH_ACCEPT,
  graphFormat,
  readDocument,
} from '@/lib/read-file';

import { Button, Field, FIELD, Problem, Section } from './ui';
import { useAction } from './use-action';

const STAGES: Record<string, string> = {
  parse: 'Leer documentos',
  chunk: 'Dividir en fragmentos',
  keywords: 'Palabras clave',
  entities: 'Detectar conceptos',
  relationships: 'Detectar relaciones',
  'corpus-relationships': 'Relacionar documentos',
  'vector-index': 'Preparar la búsqueda',
  persist: 'Guardar el grafo',
};

interface StageProgress {
  readonly done: number;
  readonly failed: number;
}

export function DataPanel({
  empty,
  onChange,
}: {
  empty: boolean;
  onChange: () => Promise<void>;
}) {
  const { busy, problem, run, dismiss } = useAction();
  const [stages, setStages] = useState<Record<string, StageProgress>>({});
  const [warnings, setWarnings] = useState<readonly ApiProblem[]>([]);
  const [summary, setSummary] = useState('');
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');

  const process = (
    load: () => Promise<
      { sample: true } | { documents: readonly UploadedDocument[] }
    >,
  ) =>
    run(async () => {
      setStages({});
      setWarnings([]);
      setSummary('');
      await ingest(await load(), (event) => {
        if (event.type === 'progress') {
          const { stage, done, failed } = event;
          setStages((current) => ({ ...current, [stage]: { done, failed } }));
        } else if (event.type === 'warning') {
          setWarnings((current) => [...current, event.problem]);
        } else if (event.type === 'done') {
          setSummary(
            `Documentos procesados: ${String(event.documents)}. Sin cambios: ${String(event.unchanged)}.`,
          );
        }
      });
      await onChange();
    });

  const importFiles = (files: FileList) =>
    process(async () => {
      const documents: UploadedDocument[] = [];
      for (const file of files) {
        const document = await readDocument(file);
        if (document === undefined) {
          setWarnings((current) => [
            ...current,
            {
              title: `No se admite ${file.name}`,
              detail: `Use archivos ${DOCUMENT_ACCEPT.replaceAll(',', ', ')}.`,
            },
          ]);
        } else {
          documents.push(document);
        }
      }
      return { documents };
    });

  return (
    <>
      {empty && (
        <Section title="Empiece con un ejemplo">
          <p className="text-sm text-muted">
            Doce notas enlazadas sobre historia de la informática. No hacen
            falta claves ni servicios.
          </p>
          <Button
            primary
            disabled={busy}
            onClick={() =>
              void process(() => Promise.resolve({ sample: true }))
            }
          >
            Cargar ejemplo
          </Button>
        </Section>
      )}
      <Section title="Importar documentos">
        <Field label="Archivos" hint="Markdown, texto, HTML, PDF o DOCX.">
          <input
            type="file"
            multiple
            accept={DOCUMENT_ACCEPT}
            disabled={busy}
            className={FIELD}
            onChange={(event) => {
              const input = event.currentTarget;
              if (input.files !== null && input.files.length > 0) {
                void importFiles(input.files).then(() => {
                  input.value = '';
                });
              }
            }}
          />
        </Field>
        <details className="text-sm">
          <summary className="cursor-pointer">Escribir un texto</summary>
          <form
            className="mt-3 space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void process(() =>
                Promise.resolve({
                  documents: [
                    {
                      name: `${title.trim()}.md`,
                      mimeType: 'text/markdown',
                      content: text,
                    },
                  ],
                }),
              );
            }}
          >
            <Field label="Título del texto">
              <input
                required
                value={title}
                className={FIELD}
                onChange={(event) => {
                  setTitle(event.target.value);
                }}
              />
            </Field>
            <Field
              label="Contenido"
              hint="Enlace otras notas con [[Nombre de la nota]]."
            >
              <textarea
                required
                rows={6}
                value={text}
                className={FIELD}
                onChange={(event) => {
                  setText(event.target.value);
                }}
              />
            </Field>
            <Button primary type="submit" disabled={busy}>
              Procesar texto
            </Button>
          </form>
        </details>
        <div aria-live="polite" className="space-y-2 text-sm">
          {Object.keys(stages).length > 0 && (
            <ul className="space-y-1">
              {Object.entries(stages).map(([stage, { done, failed }]) => (
                <li key={stage} className="flex justify-between gap-2">
                  <span>{STAGES[stage] ?? stage}</span>
                  <span className="tabular-nums text-muted">
                    {done}
                    {failed > 0 && ` · ${String(failed)} con error`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {busy && <p className="text-muted">Procesando…</p>}
          {summary !== '' && <p>{summary}</p>}
        </div>
        {warnings.map((warning, index) => (
          <Problem key={index} problem={warning} />
        ))}
        {problem !== null && <Problem problem={problem} onDismiss={dismiss} />}
      </Section>
      <Section title="Importar un grafo">
        <Field label="Al importar">
          <select
            value={mode}
            className={FIELD}
            onChange={(event) => {
              setMode(event.target.value as 'merge' | 'replace');
            }}
          >
            <option value="merge">Combinar con el grafo actual</option>
            <option value="replace">Sustituir el grafo actual</option>
          </select>
        </Field>
        <Field label="Archivo del grafo" hint="JSON, JSONL, GraphML o GEXF.">
          <input
            type="file"
            accept={GRAPH_ACCEPT}
            disabled={busy}
            className={FIELD}
            onChange={(event) => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              if (file === undefined) {
                return;
              }
              void run(async () => {
                const format = graphFormat(file.name);
                input.value = '';
                if (format === undefined) {
                  throw new ApiError({
                    title: `No se admite ${file.name}`,
                    detail: 'Use un archivo JSON, JSONL, GraphML o GEXF.',
                  });
                }
                await send('POST', '/api/import', {
                  format,
                  mode,
                  content: await file.text(),
                });
                await onChange();
              });
            }}
          />
        </Field>
      </Section>
      {!empty && (
        <Section title="Exportar">
          <div className="flex flex-wrap gap-2 text-sm">
            {['json', 'jsonl', 'graphml', 'gexf'].map((format) => (
              <a
                key={format}
                download
                href={`/api/export?format=${format}`}
                className="rounded-md border border-line px-3 py-1.5 font-medium uppercase hover:bg-hover"
              >
                {format}
              </a>
            ))}
          </div>
          <Button
            disabled={busy}
            onClick={() => {
              if (window.confirm('¿Eliminar todos los nodos y relaciones?')) {
                void run(async () => {
                  await send('DELETE', '/api/graph');
                  await onChange();
                });
              }
            }}
          >
            Vaciar el grafo
          </Button>
        </Section>
      )}
    </>
  );
}
