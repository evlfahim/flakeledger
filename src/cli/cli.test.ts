import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

describe('CLI', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'fl-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  it('ingests and reports', () => {
    const xml = `<?xml version="1.0"?><testsuites><testsuite name="s"><testcase classname="c" name="flaky" time="0.1"><failure message="x"/></testcase></testsuite></testsuites>`;
    const xmlPath = join(dir, 'r.xml');
    writeFileSync(xmlPath, xml);
    const db = join(dir, 'l.db');
    const out = execFileSync('npx', ['tsx', 'src/cli/index.ts', 'ingest', xmlPath, '--db', db], { encoding: 'utf8' });
    expect(out).toContain('ingested run');
    // report exits 0 or 1; just check it runs
    try {
      execFileSync('npx', ['tsx', 'src/cli/index.ts', 'report', '--db', db], { encoding: 'utf8', stdio: 'pipe' });
    } catch (e: any) {
      // exit code 1 is expected (flaky)
      expect(e.status).toBe(1);
    }
  });
});
