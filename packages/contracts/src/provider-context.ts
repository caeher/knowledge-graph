import type { ProviderKind } from './provider-kinds.js';

export interface ProviderLogger {
  debug(message: string, context?: Record<string, unknown>): void;
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}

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
