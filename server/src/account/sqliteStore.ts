import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { SqlBatchStatement, SqlExecutor, SqlParam } from './store.js';

export class NodeSqliteExecutor implements SqlExecutor {
  private readonly db: DatabaseSync;
  private txTail: Promise<unknown> = Promise.resolve();
  private txDepth = 0;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
  }

  async all<T = Record<string, unknown>>(
    sql: string,
    params: readonly SqlParam[] = [],
  ): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    return stmt.all(...params) as T[];
  }

  async first<T = Record<string, unknown>>(
    sql: string,
    params: readonly SqlParam[] = [],
  ): Promise<T | null> {
    const stmt = this.db.prepare(sql);
    const row = stmt.get(...params) as T | undefined;
    return row ?? null;
  }

  async run(
    sql: string,
    params: readonly SqlParam[] = [],
  ): Promise<{ changes: number }> {
    const stmt = this.db.prepare(sql);
    const res = stmt.run(...params);
    return { changes: Number(res.changes ?? 0) };
  }

  async execStatements(statements: readonly string[]): Promise<void> {
    for (const s of statements) {
      this.db.exec(s);
    }
  }

  async batch(statements: readonly SqlBatchStatement[]): Promise<Array<{ changes: number }>> {
    return this.transaction(async () => {
      const results: Array<{ changes: number }> = [];
      for (const s of statements) {
        results.push(await this.run(s.sql, s.params ?? []));
      }
      return results;
    });
  }

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    // Support nested calls inside the same serialized transaction via savepoints
    if (this.txDepth > 0) {
      const sp = `sp_${this.txDepth}`;
      this.txDepth++;
      this.db.exec(`SAVEPOINT ${sp};`);
      try {
        const result = await fn();
        this.db.exec(`RELEASE SAVEPOINT ${sp};`);
        return result;
      } catch (err) {
        try {
          this.db.exec(`ROLLBACK TO SAVEPOINT ${sp};`);
          this.db.exec(`RELEASE SAVEPOINT ${sp};`);
        } catch {
          // ignore rollback errors
        }
        throw err;
      } finally {
        this.txDepth--;
      }
    }

    const runExclusive = async (): Promise<T> => {
      this.txDepth = 1;
      this.db.exec('BEGIN IMMEDIATE;');
      try {
        const result = await fn();
        this.db.exec('COMMIT;');
        return result;
      } catch (err) {
        try {
          this.db.exec('ROLLBACK;');
        } catch {
          // ignore rollback errors
        }
        throw err;
      } finally {
        this.txDepth = 0;
      }
    };

    const next = this.txTail.then(runExclusive, runExclusive);
    this.txTail = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  close(): void {
    this.db.close();
  }
}
