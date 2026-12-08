'use client';

import type {
  GraphEdge,
  GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';
import { useState, type FormEvent } from 'react';

import { send } from '@/lib/api';

import { Button, Field, FIELD, Problem, Section } from './ui';
import { useAction } from './use-action';

const formValues = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget));
};

export function EditPanel({
  snapshot,
  selectedId,
  onSelect,
  onChange,
}: {
  snapshot: GraphSnapshot;
  selectedId: string | undefined;
  onSelect: (nodeId: string) => void;
  onChange: () => Promise<void>;
}) {
  const node = snapshot.nodes.find(({ id }) => id === selectedId);
  const nodeAction = useAction();
  const edgeAction = useAction();
  const [editing, setEditing] = useState<string>();
  const labels = new Map(snapshot.nodes.map(({ id, label }) => [id, label]));
  const edges =
    node === undefined
      ? []
      : snapshot.edges.filter(
          ({ source, target }) => source === node.id || target === node.id,
        );
  // Los fragmentos se gestionan con su documento.
  const linkable = snapshot.nodes
    .filter(({ type }) => type !== 'chunk')
    .sort((a, b) => a.label.localeCompare(b.label));

  const removeEdge = (edge: GraphEdge) =>
    edgeAction.run(async () => {
      await send('DELETE', `/api/edges?id=${encodeURIComponent(edge.id)}`);
      await onChange();
    });

  return (
    <>
      <Section title={node === undefined ? 'Nodo nuevo' : 'Editar nodo'}>
        <form
          key={node?.id ?? 'new'}
          className="space-y-3"
          onSubmit={(event) => {
            const form = event.currentTarget;
            const values = formValues(event);
            void nodeAction.run(async () => {
              const response = await send('POST', '/api/nodes', {
                ...values,
                ...(node === undefined ? {} : { id: node.id }),
              });
              const { id } = (await response.json()) as { id: string };
              form.reset();
              await onChange();
              onSelect(id);
            });
          }}
        >
          <Field label="Nombre">
            <input
              name="label"
              required
              defaultValue={node?.label}
              className={FIELD}
            />
          </Field>
          <Field label="Tipo">
            <input
              name="type"
              required
              defaultValue={node?.type ?? 'concept'}
              list="node-types"
              className={FIELD}
            />
          </Field>
          <datalist id="node-types">
            {[...new Set(snapshot.nodes.map(({ type }) => type))].map(
              (type) => (
                <option key={type} value={type} />
              ),
            )}
          </datalist>
          <Field label="Descripción">
            <textarea
              name="content"
              rows={3}
              defaultValue={node?.content}
              className={FIELD}
            />
          </Field>
          <div className="flex gap-2">
            <Button primary type="submit" disabled={nodeAction.busy}>
              {node === undefined ? 'Crear nodo' : 'Guardar'}
            </Button>
            {node !== undefined && (
              <Button
                disabled={nodeAction.busy}
                onClick={() => {
                  void nodeAction.run(async () => {
                    await send(
                      'DELETE',
                      `/api/nodes?id=${encodeURIComponent(node.id)}`,
                    );
                    await onChange();
                  });
                }}
              >
                Eliminar nodo
              </Button>
            )}
          </div>
        </form>
        {nodeAction.problem !== null && (
          <Problem
            problem={nodeAction.problem}
            onDismiss={nodeAction.dismiss}
          />
        )}
      </Section>
      <Section title="Relaciones">
        {node === undefined ? (
          <p className="text-sm text-muted">
            Seleccione un nodo del grafo para relacionarlo con otros.
          </p>
        ) : (
          <>
            <form
              className="space-y-3"
              onSubmit={(event) => {
                const values = formValues(event);
                void edgeAction.run(async () => {
                  await send('POST', '/api/edges', {
                    source: node.id,
                    target: values['target'],
                    type: values['type'],
                    directed: values['directed'] === 'on',
                  });
                  await onChange();
                });
              }}
            >
              <Field label="Relacionar con">
                <select name="target" required className={FIELD}>
                  {linkable.map(({ id, label }) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label="Tipo de relación"
                hint="En mayúsculas, como WORKS_AT."
              >
                <input
                  name="type"
                  required
                  pattern="[A-Z][A-Z0-9_]*"
                  defaultValue="RELATED_TO"
                  className={FIELD}
                />
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="directed" defaultChecked />
                Tiene sentido (va de un nodo al otro)
              </label>
              <Button primary type="submit" disabled={edgeAction.busy}>
                Crear relación
              </Button>
            </form>
            <ul className="space-y-2 text-sm">
              {edges.map((edge) => (
                <li
                  key={edge.id}
                  className="space-y-2 rounded-md border border-line p-2"
                >
                  <p className="break-words">
                    {labels.get(edge.source)}{' '}
                    <span className="text-muted">
                      {edge.type} {edge.directed ? '→' : '—'}
                    </span>{' '}
                    {labels.get(edge.target)}
                  </p>
                  {editing === edge.id ? (
                    <form
                      className="flex gap-2"
                      onSubmit={(event) => {
                        const values = formValues(event);
                        void edgeAction.run(async () => {
                          await send('POST', '/api/edges', {
                            id: edge.id,
                            type: values['type'],
                            directed: edge.directed,
                          });
                          setEditing(undefined);
                          await onChange();
                        });
                      }}
                    >
                      <input
                        name="type"
                        aria-label="Tipo de relación"
                        required
                        pattern="[A-Z][A-Z0-9_]*"
                        defaultValue={edge.type}
                        className={FIELD}
                      />
                      <Button type="submit" disabled={edgeAction.busy}>
                        Guardar
                      </Button>
                    </form>
                  ) : (
                    <div className="flex gap-3 text-xs">
                      <button
                        type="button"
                        className="cursor-pointer underline"
                        onClick={() => {
                          setEditing(edge.id);
                        }}
                      >
                        Cambiar tipo
                      </button>
                      <button
                        type="button"
                        className="cursor-pointer underline"
                        onClick={() => void removeEdge(edge)}
                      >
                        Eliminar
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        {edgeAction.problem !== null && (
          <Problem
            problem={edgeAction.problem}
            onDismiss={edgeAction.dismiss}
          />
        )}
      </Section>
    </>
  );
}
