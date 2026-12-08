'use client';

import type { GraphSnapshot } from '@caeher/knowledge-graph-graph-model';
import { useEffect, useState, type Ref } from 'react';

import { getJson, toProblem } from '@/lib/api';
import type { ApiProblem, EdgeEvidence, NodeDetails } from '@/lib/api-types';
import { isInferred } from '@/lib/view-settings';

import { Button, Problem, Section } from './ui';

const ORIGINS: Record<string, string> = {
  explicit: 'Indicada en el origen',
  structural: 'Enlace o estructura del documento',
  manual: 'Creada a mano',
  extracted: 'Extraída del texto',
  inferred: 'Deducida',
  semantic: 'Por similitud de significado',
};

const percent = (value: number): string =>
  `${String(Math.round(value * 100))} %`;

function NodeLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="cursor-pointer text-left font-medium break-words text-accent underline"
    >
      {label}
    </button>
  );
}

function Evidence({ evidence }: { evidence: EdgeEvidence }) {
  return (
    <li className="space-y-1">
      <p className="text-xs text-muted">
        {ORIGINS[evidence.origin] ?? evidence.origin}
        {evidence.confidence !== undefined &&
          ` · confianza ${percent(evidence.confidence)}`}
        {evidence.documentLabel !== undefined && ` · ${evidence.documentLabel}`}
      </p>
      {evidence.quote !== undefined && (
        <blockquote className="border-l-2 border-line pl-2 break-words whitespace-pre-line">
          {evidence.quote}
        </blockquote>
      )}
    </li>
  );
}

export function DetailsPanel({
  ref,
  nodeId,
  snapshot,
  onSelect,
  onEdit,
  onClose,
}: {
  ref: Ref<HTMLElement>;
  nodeId: string;
  snapshot: GraphSnapshot;
  onSelect: (nodeId: string) => void;
  onEdit: () => void;
  onClose: () => void;
}) {
  const [details, setDetails] = useState<NodeDetails>();
  const [problem, setProblem] = useState<ApiProblem>();
  useEffect(() => {
    let current = true;
    setDetails(undefined);
    setProblem(undefined);
    getJson<NodeDetails>(`/api/details?id=${encodeURIComponent(nodeId)}`).then(
      (next) => {
        if (current) {
          setDetails(next);
        }
      },
      (error: unknown) => {
        if (current) {
          setProblem(toProblem(error));
        }
      },
    );
    return () => {
      current = false;
    };
  }, [nodeId, snapshot]);

  const node = snapshot.nodes.find(({ id }) => id === nodeId);
  if (node === undefined) {
    return null;
  }
  const labels = new Map(snapshot.nodes.map(({ id, label }) => [id, label]));
  const community = snapshot.communities.find(({ memberNodeIds }) =>
    memberNodeIds.includes(nodeId),
  );
  const properties = Object.entries(node.properties);
  return (
    <aside
      ref={ref}
      tabIndex={-1}
      aria-label={`Detalle de ${node.label}`}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          onClose();
        }
      }}
      className="max-h-[45dvh] shrink-0 overflow-y-auto border-line bg-panel outline-none max-md:border-t md:max-h-none md:w-88 md:border-l"
    >
      <Section title={node.label}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-muted">Tipo</dt>
          <dd>{node.type}</dd>
          {community !== undefined && (
            <>
              <dt className="text-muted">Comunidad</dt>
              <dd>{community.label ?? community.id}</dd>
            </>
          )}
          {node.aliases.length > 0 && (
            <>
              <dt className="text-muted">También</dt>
              <dd>{node.aliases.join(', ')}</dd>
            </>
          )}
          {properties.map(([key, value]) => (
            <div key={key} className="contents">
              <dt className="text-muted">{key}</dt>
              <dd className="break-words">
                {typeof value === 'string' ? value : JSON.stringify(value)}
              </dd>
            </div>
          ))}
        </dl>
        {node.content !== undefined && node.content !== '' && (
          <p className="max-h-48 overflow-y-auto text-sm whitespace-pre-line">
            {node.content}
          </p>
        )}
        <div className="flex gap-2">
          <Button onClick={onEdit}>Editar</Button>
          <Button onClick={onClose}>Cerrar detalle</Button>
        </div>
      </Section>
      {problem !== undefined && (
        <div className="p-4">
          <Problem problem={problem} />
        </div>
      )}
      {details !== undefined && (
        <>
          {details.documents.length > 0 && (
            <Section title="Documentos relacionados">
              <ul className="space-y-1 text-sm">
                {details.documents.map(({ id, label }) => (
                  <li key={id}>
                    <NodeLink
                      label={label}
                      onClick={() => {
                        onSelect(id);
                      }}
                    />
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {details.backlinks.length > 0 && (
            <Section title="Enlazado desde">
              <ul className="space-y-2 text-sm">
                {details.backlinks.map(
                  ({ sourceId, sourceLabel, fragment }, index) => (
                    <li key={index}>
                      <NodeLink
                        label={sourceLabel}
                        onClick={() => {
                          onSelect(sourceId);
                        }}
                      />
                      {fragment !== '' && (
                        <p className="text-muted">{fragment}</p>
                      )}
                    </li>
                  ),
                )}
              </ul>
            </Section>
          )}
          <Section title={`Relaciones (${String(details.edges.length)})`}>
            <ul className="space-y-3 text-sm">
              {details.edges.map(({ edge, evidence }) => {
                const outgoing = edge.source === nodeId;
                const other = outgoing ? edge.target : edge.source;
                return (
                  <li key={edge.id} className="space-y-1.5">
                    <p>
                      <span className="text-muted">
                        {edge.directed ? (outgoing ? '→' : '←') : '—'}{' '}
                        {edge.type}{' '}
                      </span>
                      <NodeLink
                        label={labels.get(other) ?? other}
                        onClick={() => {
                          onSelect(other);
                        }}
                      />
                    </p>
                    <details>
                      <summary className="cursor-pointer text-xs">
                        {isInferred(edge) ? '≈ Inferida' : 'Explícita'} · ver
                        evidencia
                      </summary>
                      <ul className="mt-2 space-y-2">
                        {evidence.length === 0 ? (
                          <li className="text-xs text-muted">
                            Esta relación no guarda su origen.
                          </li>
                        ) : (
                          evidence.map((item, index) => (
                            <Evidence key={index} evidence={item} />
                          ))
                        )}
                      </ul>
                    </details>
                  </li>
                );
              })}
            </ul>
          </Section>
        </>
      )}
    </aside>
  );
}
