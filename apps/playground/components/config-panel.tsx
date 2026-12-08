'use client';

import { useCallback, useEffect, useState } from 'react';

import { getJson, send } from '@/lib/api';
import type {
  CatalogSection,
  ConfigResponse,
  HealthResponse,
  PlaygroundConfig,
} from '@/lib/api-types';

import { Button, Field, FIELD, Problem, Section } from './ui';
import { useAction } from './use-action';

const SECTIONS: readonly (readonly [CatalogSection, string])[] = [
  ['graphStorage', 'Almacenamiento del grafo'],
  ['vectorStorage', 'Almacenamiento de vectores'],
  ['llm', 'Modelo para extraer conceptos'],
  ['embedding', 'Modelo para la búsqueda semántica'],
];

export function ConfigPanel({ onChange }: { onChange: () => Promise<void> }) {
  const { busy, problem, run, dismiss } = useAction();
  const [available, setAvailable] = useState<ConfigResponse>();
  const [config, setConfig] = useState<PlaygroundConfig>();
  const [copyData, setCopyData] = useState(true);
  const [health, setHealth] = useState<HealthResponse>();
  const [applied, setApplied] = useState(false);

  const load = useCallback(
    () =>
      run(async () => {
        const response = await getJson<ConfigResponse>('/api/config');
        setAvailable(response);
        setConfig(response.config);
      }),
    [run],
  );
  useEffect(() => {
    void load();
  }, [load]);

  if (available === undefined || config === undefined) {
    return (
      <Section title="Configuración">
        {problem === null ? (
          <p className="text-sm text-muted">Cargando…</p>
        ) : (
          <Problem problem={problem} />
        )}
      </Section>
    );
  }
  const model = available.catalog.llm.find(({ id }) => id === config.llm);
  return (
    <>
      <Section title="Providers y almacenamientos">
        <p className="text-sm text-muted">
          Las claves se leen del archivo .env.local del servidor y nunca pasan
          por el navegador.
        </p>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            setApplied(false);
            void run(async () => {
              const response = await send('POST', '/api/config', {
                ...config,
                copyData,
              });
              const report = (await response.json()) as HealthResponse;
              setHealth(report);
              if (report.ok) {
                setApplied(true);
                await onChange();
              }
            });
          }}
        >
          {SECTIONS.map(([section, label]) => {
            const options = available.catalog[section];
            const current = options.find(({ id }) => id === config[section]);
            return (
              <Field key={section} label={label} hint={current?.description}>
                <select
                  value={config[section]}
                  className={FIELD}
                  onChange={(event) => {
                    setConfig({
                      ...config,
                      [section]: event.target.value,
                      ...(section === 'llm' ? { llmModel: '' } : {}),
                    });
                  }}
                >
                  {options.map((option) => (
                    <option
                      key={option.id}
                      value={option.id}
                      disabled={option.missing.length > 0}
                    >
                      {option.label}
                      {option.missing.length > 0 &&
                        ` (falta ${option.missing.join(', ')})`}
                    </option>
                  ))}
                </select>
              </Field>
            );
          })}
          {model?.defaultModel !== undefined && (
            <Field label="Nombre del modelo">
              <input
                value={config.llmModel}
                placeholder={model.defaultModel}
                className={FIELD}
                onChange={(event) => {
                  setConfig({ ...config, llmModel: event.target.value });
                }}
              />
            </Field>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={copyData}
              onChange={(event) => {
                setCopyData(event.target.checked);
              }}
            />
            Copiar el grafo actual al nuevo almacenamiento
          </label>
          <div className="flex flex-wrap gap-2">
            <Button primary type="submit" disabled={busy}>
              {busy ? 'Comprobando…' : 'Aplicar'}
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                setApplied(false);
                void run(async () => {
                  setHealth(await getJson<HealthResponse>('/api/health'));
                });
              }}
            >
              Comprobar estado
            </Button>
          </div>
        </form>
        {problem !== null && <Problem problem={problem} onDismiss={dismiss} />}
        {applied && (
          <p role="status" className="text-sm">
            Configuración aplicada.
          </p>
        )}
      </Section>
      {health !== undefined && (
        <Section title="Estado">
          {!health.ok && (
            <p className="text-sm text-muted">
              Si acaba de aplicar cambios, no se han guardado: sigue en uso la
              configuración anterior.
            </p>
          )}
          <ul className="space-y-2 text-sm">
            {health.entries.map((entry) => (
              <li key={`${entry.kind}/${entry.name}`} className="space-y-1">
                <div className="flex justify-between gap-2">
                  <span>
                    {entry.name}{' '}
                    <span className="text-muted">{entry.kind}</span>
                  </span>
                  <span className={entry.ok ? 'text-muted' : 'text-danger'}>
                    {entry.ok ? 'Disponible' : 'Con error'}
                  </span>
                </div>
                {entry.problem !== undefined && (
                  <Problem problem={entry.problem} />
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
