export const SECRET_REF_KIND = 'secret_ref' as const;

export type SecretRef<T extends string = string> = {
  readonly kind: typeof SECRET_REF_KIND;
  readonly id: string;
  readonly resolve: () => T | Promise<T>;
};

export type SecretResolver = () => string | Promise<string>;

export function createSecretRef(
  id: string,
  resolve: SecretResolver,
): SecretRef {
  return { kind: SECRET_REF_KIND, id, resolve };
}

export function isSecretRef(value: unknown): value is SecretRef {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as SecretRef).kind === SECRET_REF_KIND &&
    typeof (value as SecretRef).id === 'string' &&
    typeof (value as SecretRef).resolve === 'function'
  );
}

/**
 * Compara la clave sin separadores ni mayúsculas para cubrir `openaiApiKey`,
 * `x-api-key` o `client_secret`. `token` solo cuenta en singular y al final:
 * `maxTokens` o `tokensPerMinute` son límites, no credenciales.
 */
const SENSITIVE_CONFIG_KEY =
  /(?:apikey|accesskey|privatekey|secretkey|signingkey|encryptionkey|token|secret|password|passwd|passphrase|credentials?|bearer|connectionstring)$|^(?:(?:proxy)?authorization|(?:set)?cookie)$/;

export function isSensitiveConfigKey(key: string): boolean {
  return SENSITIVE_CONFIG_KEY.test(
    key.replace(/[^a-z0-9]/gi, '').toLowerCase(),
  );
}
