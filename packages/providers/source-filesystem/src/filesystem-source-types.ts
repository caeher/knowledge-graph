export interface FilesystemSourceOptions {
  /** Directorio raíz absoluto o relativo al proceso. */
  readonly rootDirectory: string;
  /** Patrones minimatch relativos al raíz; por defecto incluye todos los archivos. */
  readonly include?: readonly string[] | undefined;
  /** Patrones adicionales de exclusión relativos al raíz. */
  readonly exclude?: readonly string[] | undefined;
  /** Cuando es `true` (predeterminado), aplica `.gitignore` del raíz. */
  readonly respectGitignore?: boolean | undefined;
  /** Nombre del provider en el registro; por defecto `filesystem`. */
  readonly name?: string | undefined;
}
