import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const CLI = ['npx', 'tsx', 'src/cli/index.ts'];

function run(args: string[]) {
  return spawnSync('npx', ['tsx', 'src/cli/index.ts', ...args], { encoding: 'utf8' });
}

describe('CLI', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'fl-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  const xml = `<?xml version="1.0"?><testsuites><testsuite name="s"><testcase classname="c" name="flaky" time="0.1"><failure message="x"/></testcase></testsuite></testsuites>`;

  it('ingests and reports', () => {
    const xmlPath = join(dir, 'r.xml');
    writeFileSync(xmlPath, xml);
    const db = join(dir, 'l.db');
    const out = execFileSync('npx', ['tsx', 'src/cli/index.ts', 'ingest', xmlPath, '--db', db], { encoding: 'utf8' });
    expect(out).toContain('ingested run');
    const r = run(['report', '--db', db]);
    expect([0, 1]).toContain(r.status);
  });

  it('report --json emits machine-readable output with summary and exit code', () => {
    const xmlPath = join(dir, 'r.xml');
    writeFileSync(xmlPath, xml);
    const db = join(dir, 'l.db');
    run(['ingest', xmlPath, '--db', db]);
    const r = run(['report', '--db', db, '--json']);
    expect([0, 1]).toContain(r.status);
    const parsed = JSON.parse(r.stdout);
    expect(parsed.summary).toBeDefined();
    expect(parsed.summary.total).toBe(1);
    expect(Array.isArray(parsed.verdicts)).toBe(true);
    expect(Array.isArray(parsed.quarantine)).toBe(true);
    expect(parsed.exitCode).toBe(r.status);
  });

  it('exits 0 when clean and 1 when flaky', { timeout: 30000 }, () => {
    const db = join(dir, 'l.db');
    // empty db → clean
    const r0 = run(['report', '--db', db]);
    expect(r0.status).toBe(0);
    // ingest a failing test 4 times to trigger quarantine
    const xmlPath = join(dir, 'r.xml');
    writeFileSync(xmlPath, xml);
    for (let i = 0; i < 4; i++) run(['ingest', xmlPath, '--db', db]);
    const r1 = run(['report', '--db', db]);
    expect(r1.status).toBe(1);
  });

  it('exits 2 on usage error', () => {
    const r = run(['bogus']);
    expect(r.status).toBe(2);
  });
});
