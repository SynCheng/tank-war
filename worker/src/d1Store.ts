import type { SqlBatchStatement, SqlExecutor, SqlParam } from '../../server/src/account/store.js';

export class D1SqlExecutor implements SqlExecutor {
  constructor(private readonly db: D1Database) {}

  async all<T = Record<string, unknown>>(
    sql: string,
    params: readonly SqlParam[] = [],
  ): Promise<T[]> {
    const res = await this.db.prepare(sql).bind(...params).all<T>();
    return res.results ?? [];
  }

  async first<T = Record<string, unknown>>(
    sql: string,
    params: readonly SqlParam[] = [],
  ): Promise<T | null> {
    const row = await this.db.prepare(sql).bind(...params).first<T>();
    return row ?? null;
  }

  async run(
    sql: string,
    params: readonly SqlParam[] = [],
  ): Promise<{ changes: number }> {
    const res = await this.db.prepare(sql).bind(...params).run();
    return { changes: Number(res.meta?.changes ?? 0) };
  }

  async execStatements(statements: readonly string[]): Promise<void> {
    const prepared = statements.map((s) => this.db.prepare(s));
    if (prepared.length > 0) {
      await this.db.batch(prepared);
    }
  }

  async batch(statements: readonly SqlBatchStatement[]): Promise<Array<{ changes: number }>> {
    if (statements.length === 0) return [];
    const prepared = statements.map((s) =>
      this.db.prepare(s.sql).bind(...(s.params ?? [])),
    );
    const results = await this.db.batch(prepared);
    return results.map((r) => ({ changes: Number(r.meta?.changes ?? 0) }));
  }

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    return fn();
  }
}
