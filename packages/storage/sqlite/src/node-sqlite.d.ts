declare module 'node:sqlite' {
  export interface DatabaseSyncOptions {
    readonly open?: boolean | undefined;
    readonly readOnly?: boolean | undefined;
    readonly timeout?: number | undefined;
    readonly enableForeignKeyConstraints?: boolean | undefined;
  }

  export interface StatementResultingChanges {
    readonly changes: number;
    readonly lastInsertRowid: number | bigint;
  }

  export class StatementSync {
    run(...params: unknown[]): StatementResultingChanges;
    get(...params: unknown[]): Record<string, unknown> | undefined;
    all(...params: unknown[]): Record<string, unknown>[];
    close(): void;
  }

  export class DatabaseSync {
    constructor(path: string, options?: DatabaseSyncOptions);
    close(): void;
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
  }
}
