import type { Logger } from './logging.js';
import type { ProviderKind } from './provider-kinds.js';

/** Subconjunto de {@link Logger} inyectado en providers. */
export type ProviderLogger = Pick<Logger, 'debug' | 'info' | 'warn' | 'error'>;

export interface ProviderEventEmitter {
  emit(eventType: string, payload?: unknown): void;
}

export interface ProviderResolver {
  resolve<K extends ProviderKind>(
    kind: K,
    name?: string | undefined,
  ): import('./provider.js').Provider<K>;
}

/**
 * Contexto de arranque y ciclo de vida compartido entre providers.
 */
export interface ProviderContext {
  readonly logger: ProviderLogger;
  readonly events: ProviderEventEmitter;
  readonly providers: ProviderResolver;
}

export interface ProviderWorkspace {
  readonly root: string;
}

/**
 * Contexto por invocación de trabajo (pipeline, health checks bajo carga, etc.).
 */
export interface ProcessingContext {
  readonly signal: AbortSignal;
  readonly workspace: ProviderWorkspace;
  readonly executionId: string;
  readonly logger: ProviderLogger;
}
