'use client';

import {
  cloneElement,
  useId,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react';

import type { ApiProblem } from '@/lib/api-types';

export const FIELD =
  'w-full rounded-md border border-line bg-canvas px-2.5 py-1.5 text-sm text-ink';

export function Button({
  primary = false,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={`cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
        primary
          ? 'bg-accent text-on-accent'
          : 'border border-line bg-panel text-ink hover:bg-hover'
      } ${className}`}
    />
  );
}

/** Etiqueta un único control y le asocia su ayuda. */
export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string | undefined;
  children: ReactElement<HTMLAttributes<HTMLElement>>;
}) {
  const id = useId();
  return (
    <div className="space-y-1 text-sm">
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      {cloneElement(children, {
        id,
        ...(hint === undefined ? {} : { 'aria-describedby': `${id}-hint` }),
      })}
      {hint !== undefined && (
        <p id={`${id}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3 border-b border-line p-4 last:border-b-0">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function Problem({
  problem,
  onDismiss,
}: {
  problem: ApiProblem;
  onDismiss?: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-md border border-danger bg-panel p-3 text-sm"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium text-danger">{problem.title}</p>
        {onDismiss !== undefined && (
          <button
            type="button"
            onClick={onDismiss}
            className="cursor-pointer text-xs underline"
          >
            Cerrar
          </button>
        )}
      </div>
      <p className="mt-1 break-words">{problem.detail}</p>
      {problem.hint !== undefined && (
        <p className="mt-1 text-muted">{problem.hint}</p>
      )}
    </div>
  );
}
