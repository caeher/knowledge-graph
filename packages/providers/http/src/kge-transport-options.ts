import type { SecretRef } from '@caeher/knowledge-graph-contracts';
import type { FetchLike } from '@caeher/knowledge-graph-provider-source-web';

export interface KgeTransportOptions {
  /** URL base del servicio (sin barra final obligatoria). */
  readonly baseUrl: string;
  readonly fetch?: FetchLike | undefined;
  readonly headers?: Readonly<Record<string, string>> | undefined;
  readonly apiKey?: SecretRef | undefined;
  /**
   * Permite llamar a direcciones privadas/loopback (pruebas locales). Por defecto `false`
   * en producción para reutilizar la guardia SSRF de source-web.
   */
  readonly allowPrivateAddresses?: boolean | undefined;
  /** Solicita respuestas comprimidas con `Accept-Encoding: gzip`. */
  readonly acceptCompressedResponses?: boolean | undefined;
  /** Comprime el cuerpo JSON de peticiones POST con gzip. */
  readonly compressRequestBodies?: boolean | undefined;
}
