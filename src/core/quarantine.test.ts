import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Ledger } from './ledger.js';

function addRuns(ledger: Ledger, name: string, statuses: string[], cls?: string) {
  statuses.forEach((s, i) => {
    ledger.addRun({
      source: 'json',
      startedAt: `2026-12-05T0${i}:00:00Z`,
      results: [{ name, className: cls, status: s as any }],
    });
  });
}

describe('quarantine', () => {
  let ledger: Ledger;
  beforeEach(() => { ledger = new Ledger(); });
  afterEach(() => { ledger.close(); });

  it('quarantines a flaky test via evaluateAndQuarantine', () => {
    addRuns(ledger, 'flaky', ['pass', 'fail', 'pass', 'fail', 'pass', 'fail']);
    const v = ledger.evaluateAndQuarantine('flaky');
    expect(v.action).toBe('quarantine');
    const q = ledger.getQuarantine();
    expect(q).toHaveLength(1);
    expect(q[0].testName).toBe('flaky');
    expect(q[0].releasedAt).toBeUndefined();
  });

  it('does not quarantine healthy tests', () => {
    addRuns(ledger, 'ok', ['pass', 'pass', 'pass', 'pass']);
    const v = ledger.evaluateAndQuarantine('ok');
    expect(v.action).toBe('ok');
    expect(ledger.getQuarantine()).toHaveLength(0);
  });

  it('auto-releases after N consecutive passes', () => {
    addRuns(ledger, 'flaky', ['fail', 'fail', 'fail', 'pass', 'pass', 'pass']);
    ledger.quarantineTest('flaky', undefined, 'test', 3);
    const r = ledger.syncQuarantine('flaky');
    expect(r?.consecutivePasses).toBe(3);
    expect(r?.releasedAt).toBeDefined();
    expect(ledger.getQuarantine()).toHaveLength(0);
    expect(ledger.getQuarantine(true)).toHaveLength(1);
  });

  it('does not release before N consecutive passes', () => {
    addRuns(ledger, 'flaky', ['fail', 'fail', 'fail', 'pass', 'pass']);
    ledger.quarantineTest('flaky', undefined, 'test', 3);
    const r = ledger.syncQuarantine('flaky');
    expect(r?.consecutivePasses).toBe(2);
    expect(r?.releasedAt).toBeUndefined();
  });

  it('resets consecutive passes on a failure', () => {
    addRuns(ledger, 'flaky', ['fail', 'pass', 'pass', 'fail', 'pass']);
    ledger.quarantineTest('flaky', undefined, 'test', 3);
    const r = ledger.syncQuarantine('flaky');
    expect(r?.consecutivePasses).toBe(1);
    expect(r?.releasedAt).toBeUndefined();
  });

  it('releaseTest releases manually and is idempotent', () => {
    ledger.quarantineTest('x', undefined, 'r', 3);
    expect(ledger.releaseTest('x')).toBe(true);
    expect(ledger.releaseTest('x')).toBe(false);
  });

  it('syncAllQuarantine syncs all active quarantines', () => {
    addRuns(ledger, 'a', ['fail', 'fail', 'fail', 'pass', 'pass', 'pass']);
    addRuns(ledger, 'b', ['fail', 'fail', 'fail', 'pass']);
    ledger.quarantineTest('a', undefined, 'r', 3);
    ledger.quarantineTest('b', undefined, 'r', 3);
    const out = ledger.syncAllQuarantine();
    // a released (3 passes), b still active with 1 pass
    const a = out.find((q) => q.testName === 'a');
    const b = out.find((q) => q.testName === 'b');
    expect(a?.releasedAt).toBeDefined();
    expect(b?.releasedAt).toBeUndefined();
  });
});
