import Database from 'better-sqlite3';
import { SCHEMA_SQL, SCHEMA_VERSION } from './schema.js';
import { computeFlakiness } from './scoring.js';
import type { QuarantineEntry, TestResult, TestRun } from './types.js';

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


  quarantineTest(testName: string, className: string | undefined, reason: string, autoReleaseAfter = 3): void {
    if (!testName) throw new Error('testName is required');
    const cls = className ?? '';
    this.db.prepare(
      `INSERT INTO quarantine (test_name, class_name, quarantined_at, reason, consecutive_passes, auto_release_after, released_at)
       VALUES (?, ?, ?, ?, 0, ?, NULL)
       ON CONFLICT(test_name, class_name) DO UPDATE SET reason=excluded.reason, auto_release_after=excluded.auto_release_after,
         consecutive_passes=0, released_at=NULL, quarantined_at=excluded.quarantined_at`
    ).run(testName, cls, new Date().toISOString(), reason, autoReleaseAfter);
  }

  releaseTest(testName: string, className?: string): boolean {
    const cls = className ?? '';
    const info = this.db.prepare(
      `UPDATE quarantine SET released_at = ? WHERE test_name = ? AND class_name = ? AND released_at IS NULL`
    ).run(new Date().toISOString(), testName, cls);
    return info.changes > 0;
  }

  getQuarantine(includeReleased = false): QuarantineEntry[] {
    const rows = (includeReleased
      ? this.db.prepare('SELECT * FROM quarantine ORDER BY quarantined_at DESC').all()
      : this.db.prepare('SELECT * FROM quarantine WHERE released_at IS NULL ORDER BY quarantined_at DESC').all()
    ) as any[];
    return rows.map((r) => ({
      testName: r.test_name,
      className: r.class_name || undefined,
      quarantinedAt: r.quarantined_at,
      reason: r.reason,
      consecutivePasses: r.consecutive_passes,
      autoReleaseAfter: r.auto_release_after,
      releasedAt: r.released_at ?? undefined,
    }));
  }

  // Recompute consecutive-pass streak for a quarantined test from its history and auto-release.
  syncQuarantine(testName: string, className?: string): QuarantineEntry | null {
    const cls = className ?? '';
    const row = this.db.prepare(
      'SELECT * FROM quarantine WHERE test_name = ? AND class_name = ?'
    ).get(testName, cls) as any | undefined;
    if (!row) return null;
    if (row.released_at) return this.getQuarantine(true).find((q) => q.testName === testName && (q.className ?? '') === cls) ?? null;

    const history = this.getHistory(testName, className).filter((r) => r.status !== 'skip');
    let streak = 0;
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].status === 'pass') streak++;
      else break;
    }
    this.db.prepare('UPDATE quarantine SET consecutive_passes = ? WHERE test_name = ? AND class_name = ?').run(streak, testName, cls);
    if (streak >= row.auto_release_after) {
      this.releaseTest(testName, className);
    }
    const updated = this.db.prepare('SELECT * FROM quarantine WHERE test_name = ? AND class_name = ?').get(testName, cls) as any;
    return {
      testName: updated.test_name,
      className: updated.class_name || undefined,
      quarantinedAt: updated.quarantined_at,
      reason: updated.reason,
      consecutivePasses: updated.consecutive_passes,
      autoReleaseAfter: updated.auto_release_after,
      releasedAt: updated.released_at ?? undefined,
    };
  }

  syncAllQuarantine(): QuarantineEntry[] {
    const active = this.getQuarantine(false);
    const out: QuarantineEntry[] = [];
    for (const q of active) {
      const r = this.syncQuarantine(q.testName, q.className);
      if (r) out.push(r);
    }
    return out;
  }


  evaluateAndQuarantine(testName: string, className?: string, autoReleaseAfter = 3): import('./types.js').FlakyVerdict {
    const history = this.getHistory(testName, className);
    const verdict = computeFlakiness(history);
    if (verdict.action === 'quarantine' || verdict.action === 'fix') {
      const existing = this.getQuarantine(false).find((q) => q.testName === testName && (q.className ?? '') === (className ?? ''));
      if (!existing) this.quarantineTest(testName, className, verdict.reason, autoReleaseAfter);
    }
    return verdict;
  }


  listTests(): Array<{ name: string; className?: string }> {
    const rows = this.db.prepare(
      'SELECT DISTINCT test_name, class_name FROM results ORDER BY test_name ASC'
    ).all() as any[];
    return rows.map((r) => ({ name: r.test_name, className: r.class_name ?? undefined }));
  }

  getAllVerdicts(): import('./types.js').FlakyVerdict[] {
    return this.listTests().map((t) => computeFlakiness(this.getHistory(t.name, t.className)));
  }

  close(): void {
    this.db.close();
  }
}
