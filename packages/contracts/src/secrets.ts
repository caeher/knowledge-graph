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

const SENSITIVE_CONFIG_KEY =
  /^(api[_-]?key|access[_-]?token|auth(?:orization)?[_-]?token|token|secret|password|private[_-]?key)$/i;

export function isSensitiveConfigKey(key: string): boolean {
  return SENSITIVE_CONFIG_KEY.test(key);
}
