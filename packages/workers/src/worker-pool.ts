import {
  assertNotCancelled,
  KnowledgeGraphCancelledError,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphProviderError,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import {
  unpackError,
  type WorkerRequest,
  type WorkerResponse,
} from './protocol.js';

/** Un `Worker` de `node:worker_threads`. */
export interface NodeWorkerLike {
  postMessage(value: unknown, transfer?: readonly ArrayBuffer[]): void;
  terminate(): unknown;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  on(event: string, listener: (...args: any[]) => void): unknown;
  ref(): void;
  unref(): void;
}

/** Un `Worker` del navegador. */
export interface WebWorkerLike {
  postMessage(value: unknown, transfer: ArrayBuffer[]): void;
  terminate(): void;
  addEventListener(
    type: string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    listener: (event: any) => void,
  ): void;
}

export type WorkerLike = NodeWorkerLike | WebWorkerLike;

export interface WorkerPoolOptions {
  /**
   * Crea un worker cuyo módulo llama a `serveProviders`. Se escribe en la aplicación para
   * que el empaquetador reconozca `new Worker(new URL('…', import.meta.url))`.
   */
  readonly createWorker: () => WorkerLike;
  /** Workers simultáneos. Por defecto, los núcleos menos uno, entre 1 y 4. */
  readonly size?: number | undefined;
  /** Tareas en espera antes de rechazar otras nuevas. Por defecto 1000. */
  readonly maxQueueSize?: number | undefined;
  /** Espera máxima a que un worker arranque. Por defecto 10 s. */
  readonly startupTimeoutMs?: number | undefined;
}

export interface WorkerPoolStats {
  readonly workers: number;
  readonly running: number;
  readonly queued: number;
  /** Falso si los workers no arrancan y todo se ejecuta en el hilo principal. */
  readonly available: boolean;
}

export interface WorkerPool extends AsyncDisposable {
  readonly stats: WorkerPoolStats;
  /** Termina los workers y cancela lo pendiente. */
  dispose(): Promise<void>;
}

/** No hay workers: quien recibe este error calcula en el hilo principal. */
export class WorkersUnavailableError extends Error {
  override readonly name = 'WorkersUnavailableError';
}

/** Identidad de un worker, para volver a enviarle las tareas que le convienen. */
export type WorkerToken = object;

export interface WorkerTask {
  readonly ctx: ProcessingContext;
  readonly preferred?: WorkerToken | undefined;
  /** Se repite en cada intento, porque transferir vacía los arrays anteriores. */
  readonly createRequest: (worker: WorkerToken) => {
    readonly request: Omit<WorkerRequest, 'id'>;
    readonly transfer: ArrayBuffer[];
  };
}

export interface WorkerReply {
  readonly worker: WorkerToken;
  readonly response: Extract<
    WorkerResponse,
    { readonly type: 'result' | 'layout' | 'progress' | 'missing' }
  >;
}

interface Job extends WorkerTask {
  readonly id: number;
  readonly resolve: (reply: WorkerReply) => void;
  readonly reject: (error: unknown) => void;
  crashes: number;
}

interface Slot {
  readonly worker: WorkerLike;
  ready: boolean;
  job: Job | undefined;
  startup: ReturnType<typeof setTimeout> | undefined;
}

const isNodeWorker = (worker: WorkerLike): worker is NodeWorkerLike =>
  'unref' in worker;

/** Intentos de una tarea cuyo worker se cae, por si la causa era pasajera. */
const MAX_CRASHES = 2;

function defaultSize(): number {
  const cores =
    (globalThis.navigator as Navigator | undefined)?.hardwareConcurrency ?? 2;
  return Math.min(4, Math.max(1, cores - 1));
}

function positive(name: string, value: number, minimum = 1): number {
  if (!Number.isInteger(value) || value < minimum) {
    throw new KnowledgeGraphConfigurationError(
      `${name} must be an integer of at least ${String(minimum)}.`,
      { context: { [name]: value } },
    );
  }
  return value;
}

export class Pool implements WorkerPool {
  readonly #createWorker: () => WorkerLike;
  readonly #size: number;
  readonly #maxQueueSize: number;
  readonly #startupTimeoutMs: number;
  readonly #slots = new Set<Slot>();
  #queue: Job[] = [];
  #unavailable: WorkersUnavailableError | undefined;
  #everReady = false;
  #disposed = false;
  #lastId = 0;

  constructor(options: WorkerPoolOptions) {
    this.#createWorker = options.createWorker;
    this.#size = positive('size', options.size ?? defaultSize());
    this.#maxQueueSize = positive(
      'maxQueueSize',
      options.maxQueueSize ?? 1000,
      0,
    );
    this.#startupTimeoutMs = positive(
      'startupTimeoutMs',
      options.startupTimeoutMs ?? 10_000,
    );
  }

  get stats(): WorkerPoolStats {
    return {
      workers: this.#slots.size,
      running: [...this.#slots].filter(({ job }) => job !== undefined).length,
      queued: this.#queue.length,
      available: this.#unavailable === undefined,
    };
  }

  async execute(task: WorkerTask): Promise<WorkerReply> {
    const { signal } = task.ctx;
    assertNotCancelled(task.ctx);
    if (this.#disposed) {
      throw new KnowledgeGraphConfigurationError(
        'The worker pool is already disposed.',
      );
    }
    if (this.#unavailable !== undefined) {
      throw this.#unavailable;
    }
    const busy = this.stats.running >= this.#size;
    if (busy && this.#queue.length >= this.#maxQueueSize) {
      throw new KnowledgeGraphProviderError(
        `The worker pool already has ${String(this.#queue.length)} queued tasks.`,
        { retryable: true },
      );
    }
    let job: Job | undefined;
    const onAbort = (): void => {
      this.#cancel(job!);
    };
    try {
      return await new Promise<WorkerReply>((resolve, reject) => {
        this.#lastId += 1;
        job = { ...task, id: this.#lastId, resolve, reject, crashes: 0 };
        signal.addEventListener('abort', onAbort, { once: true });
        this.#queue.push(job);
        this.#schedule();
      });
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  }

  async dispose(): Promise<void> {
    this.#disposed = true;
    const error = new KnowledgeGraphCancelledError(
      'The worker pool was disposed.',
    );
    const jobs = this.#queue;
    this.#queue = [];
    for (const job of jobs) {
      job.reject(error);
    }
    await Promise.all(
      [...this.#slots].map((slot) => {
        slot.job?.reject(error);
        return this.#terminate(slot);
      }),
    );
  }

  [Symbol.asyncDispose](): Promise<void> {
    return this.dispose();
  }

  #cancel(job: Job): void {
    job.reject(
      new KnowledgeGraphCancelledError('The operation was cancelled.', {
        cause: job.ctx.signal.reason,
      }),
    );
    this.#queue = this.#queue.filter((queued) => queued !== job);
    const slot = [...this.#slots].find((candidate) => candidate.job === job);
    if (slot !== undefined) {
      // Un cálculo síncrono no atiende mensajes: solo se interrumpe con su worker.
      void this.#terminate(slot);
    }
    this.#schedule();
  }

  #schedule(): void {
    while (this.#queue.length > 0 && !this.#disposed) {
      const job = this.#queue[0]!;
      const idle = [...this.#slots].filter((slot) => slot.job === undefined);
      const slot =
        idle.find(({ worker }) => worker === job.preferred) ??
        idle[0] ??
        (this.#slots.size < this.#size ? this.#start() : undefined);
      if (slot === undefined) {
        return;
      }
      this.#queue.shift();
      slot.job = job;
      if (isNodeWorker(slot.worker)) {
        slot.worker.ref();
      }
      if (slot.ready) {
        this.#send(slot, job);
      }
    }
  }

  #start(): Slot | undefined {
    let worker: WorkerLike;
    try {
      worker = this.#createWorker();
    } catch (error) {
      this.#giveUp(error);
      return undefined;
    }
    const slot: Slot = {
      worker,
      ready: false,
      job: undefined,
      startup: setTimeout(() => {
        this.#crash(
          slot,
          new Error(
            `the worker did not call serveProviders() within ${String(this.#startupTimeoutMs)} ms`,
          ),
        );
      }, this.#startupTimeoutMs),
    };
    this.#slots.add(slot);
    if (isNodeWorker(worker)) {
      worker.on('message', (message: WorkerResponse) => {
        this.#receive(slot, message);
      });
      worker.on('error', (error: unknown) => {
        this.#crash(slot, error);
      });
      worker.on('exit', (code: number) => {
        this.#crash(slot, new Error(`the worker exited with ${String(code)}`));
      });
    } else {
      worker.addEventListener('message', (event: { data: WorkerResponse }) => {
        this.#receive(slot, event.data);
      });
      worker.addEventListener('error', (event: ErrorEvent) => {
        event.preventDefault();
        this.#crash(
          slot,
          event.error ?? new Error(event.message || 'the worker did not load'),
        );
      });
    }
    return slot;
  }

  #send(slot: Slot, job: Job): void {
    try {
      const { request, transfer } = job.createRequest(slot.worker);
      slot.worker.postMessage({ ...request, id: job.id }, transfer);
    } catch (cause) {
      this.#release(slot);
      job.reject(
        new KnowledgeGraphConfigurationError(
          'The input cannot be sent to a worker: it must not contain functions or class instances.',
          { cause },
        ),
      );
      this.#schedule();
    }
  }

  #receive(slot: Slot, message: WorkerResponse): void {
    if (!this.#slots.has(slot)) {
      return;
    }
    if (message.type === 'ready') {
      clearTimeout(slot.startup);
      slot.ready = true;
      this.#everReady = true;
      if (slot.job !== undefined) {
        this.#send(slot, slot.job);
      }
      return;
    }
    const { job } = slot;
    if (job?.id !== message.id) {
      return;
    }
    if (message.type === 'log') {
      job.ctx.logger[message.level](message.message, message.context as never);
      return;
    }
    this.#release(slot);
    if (message.type === 'error') {
      job.reject(unpackError(message.error));
    } else {
      job.resolve({ worker: slot.worker, response: message });
    }
    this.#schedule();
  }

  #release(slot: Slot): void {
    slot.job = undefined;
    if (isNodeWorker(slot.worker)) {
      // Un worker sin trabajo no debe mantener vivo el proceso.
      slot.worker.unref();
    }
  }

  async #terminate(slot: Slot): Promise<void> {
    this.#slots.delete(slot);
    clearTimeout(slot.startup);
    slot.job = undefined;
    await slot.worker.terminate();
  }

  #crash(slot: Slot, cause: unknown): void {
    if (!this.#slots.has(slot)) {
      return;
    }
    const { job, ready } = slot;
    void this.#terminate(slot);
    if (!ready && !this.#everReady) {
      if (job !== undefined) {
        this.#queue.unshift(job);
      }
      this.#giveUp(cause);
      return;
    }
    if (job !== undefined) {
      job.crashes += 1;
      if (job.crashes < MAX_CRASHES) {
        this.#queue.unshift(job);
      } else {
        job.reject(
          new KnowledgeGraphProviderError(
            `The worker crashed ${String(MAX_CRASHES)} times while running the task.`,
            { cause, retryable: false },
          ),
        );
      }
    }
    this.#schedule();
  }

  #giveUp(cause: unknown): void {
    this.#unavailable = new WorkersUnavailableError(
      cause instanceof Error ? cause.message : String(cause),
      { cause },
    );
    const jobs = this.#queue;
    this.#queue = [];
    for (const job of jobs) {
      job.reject(this.#unavailable);
    }
    for (const slot of this.#slots) {
      if (slot.job === undefined) {
        void this.#terminate(slot);
      }
    }
  }
}

/** Grupo de workers que comparten todos los providers envueltos con `runInWorker`. */
export function createWorkerPool(options: WorkerPoolOptions): WorkerPool {
  return new Pool(options);
}
