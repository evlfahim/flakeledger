import type { FlakyVerdict, TestResult } from './types.js';

export interface ScoringOptions {
  quarantineThreshold?: number; // score >= this → quarantine (default 0.35)
  fixThreshold?: number; // failRate >= this → fix (default 0.6)
  minRuns?: number; // below this, verdict is 'ok' (default 3)
}

const FAIL_STATUSES = new Set(['fail', 'error']);

export function computeFlakiness(history: TestResult[], options: ScoringOptions = {}): FlakyVerdict {
  const quarantineThreshold = options.quarantineThreshold ?? 0.35;
  const fixThreshold = options.fixThreshold ?? 0.6;
  const minRuns = options.minRuns ?? 3;

  const name = history[0]?.name ?? '';
  const className = history[0]?.className;

  const usable = history.filter((r) => r.status !== 'skip');
  const total = usable.length;

  if (total === 0) {
    return { testName: name, className, failRate: 0, retryPassRate: 1, currentStreak: 0, totalRuns: 0, score: 0, action: 'ok', reason: 'no data' };
  }

  const fails = usable.filter((r) => FAIL_STATUSES.has(r.status)).length;
  const failRate = fails / total;

  const retries = usable.filter((r) => r.retryOf !== undefined || r.status === 'retry');
  const retryPassRate = retries.length === 0 ? 1 : retries.filter((r) => r.status === 'pass').length / retries.length;

  // streak from the end (skips ignored)
  let streak = 0;
  const last = usable[usable.length - 1];
  const lastFail = FAIL_STATUSES.has(last.status);
  const lastPass = last.status === 'pass';
  if (lastFail || lastPass) {
    for (let i = usable.length - 1; i >= 0; i--) {
      const s = usable[i].status;
      if (lastFail && FAIL_STATUSES.has(s)) streak--;
      else if (lastPass && s === 'pass') streak++;
      else break;
    }
  }

  // score: fail rate dominates; low retry-pass rate adds flakiness; recent streak nudges
  const streakPenalty = streak < 0 ? Math.min(0.2, -streak * 0.05) : 0;
  const score = Math.min(1, failRate * 0.6 + (1 - retryPassRate) * 0.3 + streakPenalty);

  let action: FlakyVerdict['action'] = 'ok';
  let reason = 'healthy';
  if (total < minRuns) {
    action = 'ok';
    reason = `insufficient data (${total} runs)`;
  } else if (failRate >= fixThreshold) {
    action = 'fix';
    reason = `consistent failures (fail rate ${(failRate * 100).toFixed(0)}%)`;
  } else if (score >= quarantineThreshold) {
    action = 'quarantine';
    reason = `flaky (fail rate ${(failRate * 100).toFixed(0)}%, retry-pass ${(retryPassRate * 100).toFixed(0)}%)`;
  }

  return { testName: name, className, failRate, retryPassRate, currentStreak: streak, totalRuns: total, score, action, reason };
}
