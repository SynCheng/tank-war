export type SqlParam = string | number | null;

/**
 * Runtime-agnostic async SQL executor implemented by both Node `node:sqlite` and Cloudflare D1.
 */
export interface SqlExecutor {
  all<T = Record<string, unknown>>(sql: string, params?: readonly SqlParam[]): Promise<T[]>;
  first<T = Record<string, unknown>>(sql: string, params?: readonly SqlParam[]): Promise<T | null>;
  run(sql: string, params?: readonly SqlParam[]): Promise<{ changes: number }>;
  execStatements(statements: readonly string[]): Promise<void>;
}
