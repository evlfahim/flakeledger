import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const sampleXml = join(here, '..', '..', 'samples', 'sample-junit.xml');

function run(args: string[]) {
  return spawnSync('npx', ['tsx', 'src/cli/index.ts', ...args], { encoding: 'utf8' });
}

describe('end-to-end: sample JUnit XML → verdict → quarantine persisted', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'fl-e2e-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  it('ingests sample XML, emits verdict, persists quarantine across invocations', { timeout: 60000 }, () => {
    const db = join(dir, 'ledger.db');
    // ingest 4 times so the flaky test crosses the quarantine threshold
    for (let i = 0; i < 4; i++) {
      const r = run(['ingest', sampleXml, '--db', db]);
      expect(r.status).toBe(0);
    }
    // verdict out
    const rep = run(['report', '--db', db, '--json']);
    expect([0, 1]).toContain(rep.status);
    const parsed = JSON.parse(rep.stdout);
    expect(parsed.summary.total).toBeGreaterThan(0);
    expect(Array.isArray(parsed.verdicts)).toBe(true);
    const flaky = parsed.verdicts.find((v: any) => v.testName === 'flaky-login');
    expect(flaky).toBeDefined();
    expect(['quarantine', 'fix']).toContain(flaky.action);
    // quarantine state persisted: present in report and in a fresh invocation
    const q = parsed.quarantine.find((q: any) => q.testName === 'flaky-login');
    expect(q).toBeDefined();
    const rep2 = run(['report', '--db', db, '--json']);
    const parsed2 = JSON.parse(rep2.stdout);
    expect(parsed2.quarantine.some((q: any) => q.testName === 'flaky-login')).toBe(true);
  });
});
