import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import type { CaseSpec } from './cases.js';
import type { ChildMessage } from './child.js';
import type { CaseResult, CaseStatus, Measurement } from './results.js';

export interface IsolationLimits {
  readonly timeoutMs: number;
  readonly heapMb: number;
  /** Módulo del proceso hijo; solo lo cambian las pruebas. */
  readonly childPath?: string | undefined;
}

/**
 * Ejecuta un caso en su propio proceso: agotar la memoria o el tiempo cuenta como
 * resultado y no afecta a los demás.
 */
export function runIsolated(
  spec: CaseSpec,
  { timeoutMs, heapMb, childPath }: IsolationLimits,
): Promise<CaseResult> {
  return new Promise((resolve) => {
    const measurements: Measurement[] = [];
    let status: CaseStatus | undefined;
    let error: string | undefined;
    let peakMemoryMb: number | undefined;
    let output = '';
    const child = fork(
      childPath ?? fileURLToPath(new URL('./child.js', import.meta.url)),
      {
        execArgv: [`--max-old-space-size=${String(heapMb)}`, '--no-warnings'],
        stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      },
    );
    const timer = setTimeout(() => {
      status = 'timeout';
      error = `Superó ${String(timeoutMs / 1_000)} s.`;
      child.kill('SIGKILL');
    }, timeoutMs);
    child.stderr?.on('data', (data: Buffer) => {
      output = (output + data.toString()).slice(-20_000);
    });
    child.on('message', (message: ChildMessage) => {
      switch (message.type) {
        case 'measurement':
          measurements.push(message.measurement);
          break;
        case 'failed':
          status = 'failed';
          error = message.error;
          break;
        case 'done':
          status = 'completed';
          peakMemoryMb = message.peakMemoryMb;
          break;
        default: {
          const _exhaustive: never = message;
          return _exhaustive;
        }
      }
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (status === undefined) {
        const exhausted = /heap out of memory|allocation failed/i.test(output);
        status = exhausted ? 'out-of-memory' : 'failed';
        error = exhausted
          ? `Agotó ${String(heapMb)} MB de memoria.`
          : `El proceso terminó con código ${String(code)}. ${output.slice(-500)}`;
      }
      resolve({
        group: spec.group,
        engine: spec.engine,
        size: spec.size,
        status,
        ...(error === undefined ? {} : { error }),
        measurements,
        ...(peakMemoryMb === undefined ? {} : { peakMemoryMb }),
      });
    });
    child.send(spec);
  });
}
