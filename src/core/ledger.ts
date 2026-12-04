import Database from 'better-sqlite3';
import { SCHEMA_SQL, SCHEMA_VERSION } from './schema.js';
import type { TestResult, TestRun } from './types.js';

export interface LedgerOptions {
  path?: string; // default ':memory:'
}

export class Ledger {
  private db: Database.Database;

  constructor(options: LedgerOptions = {}) {
    this.db = new Database(options.path ?? ':memory:');
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.exec(SCHEMA_SQL);
    const row = this.db.prepare("SELECT value FROM schema_meta WHERE key = 'version'").get() as { value: string } | undefined;
    if (!row) {
      this.db.prepare("INSERT INTO schema_meta (key, value) VALUES ('version', ?)").run(String(SCHEMA_VERSION));
    }
  }

  addRun(run: TestRun): number {
    if (!run.source) throw new Error('run.source is required');
    if (!run.startedAt) throw new Error('run.startedAt is required');
    if (!Array.isArray(run.results)) throw new Error('run.results must be an array');

    const insertRun = this.db.prepare(
      'INSERT INTO runs (source, suite, started_at, finished_at) VALUES (?, ?, ?, ?)'
    );
    const insertResult = this.db.prepare(
      `INSERT INTO results (run_id, test_name, class_name, file, status, duration_ms, retry_of, message, stack)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const tx = this.db.transaction(() => {
      const info = insertRun.run(run.source, run.suite ?? null, run.startedAt, run.finishedAt ?? null);
      const runId = Number(info.lastInsertRowid);
      for (const r of run.results) {
        if (!r.name) throw new Error('result.name is required');
        insertResult.run(
          runId,
          r.name,
          r.className ?? null,
          r.file ?? null,
          r.status,
          r.durationMs ?? null,
          r.retryOf ?? null,
          r.message ?? null,
          r.stack ?? null
        );
      }
      return runId;
    });

    return tx();
  }

  getHistory(testName: string, className?: string): TestResult[] {
    const rows = className !== undefined
      ? this.db.prepare(
          `SELECT test_name, class_name, file, status, duration_ms, retry_of, message, stack
           FROM results WHERE test_name = ? AND class_name IS ? ORDER BY run_id ASC, id ASC`
        ).all(testName, className)
      : this.db.prepare(
          `SELECT test_name, class_name, file, status, duration_ms, retry_of, message, stack
           FROM results WHERE test_name = ? ORDER BY run_id ASC, id ASC`
        ).all(testName);

    return (rows as any[]).map((row) => ({
      name: row.test_name,
      className: row.class_name ?? undefined,
      file: row.file ?? undefined,
      status: row.status,
      durationMs: row.duration_ms ?? undefined,
      retryOf: row.retry_of ?? undefined,
      message: row.message ?? undefined,
      stack: row.stack ?? undefined,
    }));
  }

  getRuns(): Array<{ id: number; source: string; suite: string | null; startedAt: string; finishedAt: string | null }> {
    const rows = this.db.prepare('SELECT id, source, suite, started_at, finished_at FROM runs ORDER BY id ASC').all() as any[];
    return rows.map((r) => ({ id: r.id, source: r.source, suite: r.suite, startedAt: r.started_at, finishedAt: r.finished_at }));
  }

  close(): void {
    this.db.close();
  }
}
