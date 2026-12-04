import { describe, it, expect } from 'vitest';
import { computeFlakiness } from './scoring.js';
import type { TestResult } from './types.js';

const r = (status: TestResult['status'], extra: Partial<TestResult> = {}): TestResult => ({ name: 't', status, ...extra });

describe('computeFlakiness', () => {
  it('returns ok with no data', () => {
    const v = computeFlakiness([]);
    expect(v.action).toBe('ok');
    expect(v.totalRuns).toBe(0);
  });

  it('reports insufficient data below minRuns', () => {
    const v = computeFlakiness([r('fail'), r('pass')]);
    expect(v.action).toBe('ok');
    expect(v.reason).toMatch(/insufficient/);
  });

  it('flags consistent failures as fix', () => {
    const v = computeFlakiness([r('fail'), r('fail'), r('error'), r('fail')]);
    expect(v.action).toBe('fix');
    expect(v.failRate).toBe(1);
  });

  it('flags flaky tests as quarantine', () => {
    const v = computeFlakiness([r('fail'), r('pass'), r('retry', { retryOf: 't' }), r('pass')]);
    expect(v.action).toBe('quarantine');
    expect(v.score).toBeGreaterThan(0.35);
  });

  it('computes retry-pass rate', () => {
    const v = computeFlakiness([
      r('fail'), r('retry', { retryOf: 't' }), r('pass', { retryOf: 't' }), r('pass'), r('pass'),
    ]);
    expect(v.retryPassRate).toBe(0.5);
  });

  it('computes negative streak on consecutive failures', () => {
    const v = computeFlakiness([r('pass'), r('fail'), r('fail'), r('fail')]);
    expect(v.currentStreak).toBe(-3);
  });

  it('computes positive streak on consecutive passes', () => {
    const v = computeFlakiness([r('fail'), r('pass'), r('pass'), r('pass')]);
    expect(v.currentStreak).toBe(3);
  });

  it('ignores skips', () => {
    const v = computeFlakiness([r('skip'), r('pass'), r('pass'), r('pass')]);
    expect(v.totalRuns).toBe(3);
    expect(v.failRate).toBe(0);
  });
});
