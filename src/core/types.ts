export type TestStatus = 'pass' | 'fail' | 'error' | 'skip' | 'retry';

export interface TestResult {
  name: string;
  className?: string;
  file?: string;
  status: TestStatus;
  durationMs?: number;
  retryOf?: string; // name of the original test that was retried
  message?: string;
  stack?: string;
}

export interface TestRun {
  id?: number;
  source: string; // e.g. 'junit.xml' or 'json'
  suite?: string;
  startedAt: string; // ISO timestamp
  finishedAt?: string;
  results: TestResult[];
}

export interface FlakyVerdict {
  testName: string;
  className?: string;
  failRate: number; // 0..1
  retryPassRate: number; // 0..1
  currentStreak: number; // consecutive passes (positive) or failures (negative)
  totalRuns: number;
  score: number; // 0..1 flakiness score
  action: 'quarantine' | 'fix' | 'ok';
  reason: string;
}

export interface QuarantineEntry {
  testName: string;
  className?: string;
  quarantinedAt: string;
  reason: string;
  consecutivePasses: number;
  autoReleaseAfter: number;
  releasedAt?: string;
}
