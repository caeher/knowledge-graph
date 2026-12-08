'use client';

import { useCallback, useState } from 'react';

import { toProblem } from '@/lib/api';
import type { ApiProblem } from '@/lib/api-types';

/** Ejecuta una operación y guarda su error, listo para mostrarlo junto al formulario. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ApiProblem | null>(null);
  const run = useCallback(async (action: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await action();
    } catch (error) {
      setProblem(toProblem(error));
    } finally {
      setBusy(false);
    }
  }, []);
  const dismiss = useCallback(() => {
    setProblem(null);
  }, []);
  return { busy, problem, run, dismiss };
}
