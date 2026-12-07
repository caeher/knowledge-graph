import type { FetchLike } from './safe-fetch.js';
import type { SsrfGuardOptions } from './ssrf-guard.js';

export interface WebCrawlLimits {
  readonly maxPages: number;
  readonly maxDepth: number;
}

export type WebDiscoveryMode =
  | { readonly mode: 'urls'; readonly urls: readonly string[] }
  | { readonly mode: 'sitemap'; readonly sitemapUrl: string }
  | {
      readonly mode: 'crawl';
      readonly seedUrl: string;
      readonly allowedHostnames?: readonly string[] | undefined;
    };

export interface WebSourceOptions extends SsrfGuardOptions {
  readonly discovery: WebDiscoveryMode;
  readonly limits: WebCrawlLimits;
  readonly respectRobots?: boolean | undefined;
  /** Tamaño máximo de cada respuesta; por defecto 64 MiB. */
  readonly maxBodyBytes?: number | undefined;
  readonly fetch?: FetchLike | undefined;
  readonly name?: string | undefined;
}

export interface HttpApiPagination {
  readonly type: 'link-header' | 'query' | 'json-pointer';
  /** Para `query`: nombre del parámetro de página (p. ej. `page`). */
  readonly param?: string | undefined;
  /** Para `json-pointer`: clave en el JSON de respuesta con la URL de la página siguiente. */
  readonly nextUrlField?: string | undefined;
  readonly startPage?: number | undefined;
  readonly maxPages: number;
}

export interface HttpApiDocument {
  /**
   * Identificador estable en la API. Sin él, el documento se identifica por su posición
   * en la página y cambiará si se insertan otros antes.
   */
  readonly id?: string | undefined;
  readonly modifiedAt?: string | undefined;
  readonly content: string;
  readonly title?: string | undefined;
  readonly mimeType?: string | undefined;
  readonly relativePath?: string | undefined;
}

export interface HttpApiSourceOptions extends SsrfGuardOptions {
  readonly url: string;
  /** Tamaño máximo de cada respuesta; por defecto 64 MiB. */
  readonly maxBodyBytes?: number | undefined;
  readonly method?: string | undefined;
  readonly headers?: Readonly<Record<string, string>> | undefined;
  readonly body?: string | undefined;
  readonly pagination?: HttpApiPagination | undefined;
  readonly transformResponse: (
    payload: unknown,
    context: { readonly page: number; readonly url: string },
  ) => readonly HttpApiDocument[] | HttpApiDocument[];
  readonly fetch?: FetchLike | undefined;
  readonly name?: string | undefined;
}
