export type SqlParam = string | number | null;

export interface SqlBatchStatement {
  sql: string;
  params?: readonly SqlParam[];
}

/**
 * Runtime-agnostic async SQL executor implemented by both Node `node:sqlite` and Cloudflare D1.
 */
export interface SqlExecutor {
  all<T = Record<string, unknown>>(sql: string, params?: readonly SqlParam[]): Promise<T[]>;
  first<T = Record<string, unknown>>(sql: string, params?: readonly SqlParam[]): Promise<T | null>;
  run(sql: string, params?: readonly SqlParam[]): Promise<{ changes: number }>;
  execStatements(statements: readonly string[]): Promise<void>;
  /**
   * Executes multiple parameterized statements atomically (BEGIN IMMEDIATE..COMMIT on Node SQLite,
   * native D1 `db.batch()` transaction on Cloudflare Workers).
   */
  batch?(statements: readonly SqlBatchStatement[]): Promise<Array<{ changes: number }>>;
  /**
   * Executes an interactive transaction on runtimes that support it (Node SQLite).
   * On HTTP-batched runtimes (D1), falls back to running `fn()` directly while atomic
   * multi-statement writes use `batch()` and conditional SQL guards.
   */
  transaction?<T>(fn: () => Promise<T>): Promise<T>;
}
