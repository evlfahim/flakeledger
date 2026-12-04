import { XMLParser } from 'fast-xml-parser';
import type { TestResult, TestRun, TestStatus } from './types.js';

function toStatus(raw: string | undefined, hasFailure: boolean, hasError: boolean, hasSkipped: boolean): TestStatus {
  if (hasError) return 'error';
  if (hasFailure) return 'fail';
  if (hasSkipped) return 'skip';
  return 'pass';
}

function asArray<T>(v: T | T[] | undefined | null): T[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

export function parseJunitXml(xml: string, source = 'junit.xml'): TestRun {
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', isArray: (name) => name === 'testcase' || name === 'testsuite' });
  const doc = parser.parse(xml);
  const root = doc.testsuites ?? doc.testsuite ?? doc;
  const suites = asArray(root.testsuite ?? root);
  const results: TestResult[] = [];
  let suiteName: string | undefined;
  let startedAt: string | undefined;
  let finishedAt: string | undefined;

  const walk = (suite: any, parentName?: string) => {
    const name = suite['@_name'] ?? suite['@_classname'] ?? parentName;
    if (!suiteName && name) suiteName = name;
    if (!startedAt && suite['@_timestamp']) startedAt = suite['@_timestamp'];
    const cases = asArray(suite.testcase);
    for (const tc of cases) {
      const className = tc['@_classname'] ?? undefined;
      const name = tc['@_name'] ?? 'unknown';
      const time = tc['@_time'] !== undefined ? Number(tc['@_time']) * 1000 : undefined;
      const fail = tc.failure !== undefined || tc.error !== undefined;
      const err = tc.error !== undefined;
      const skip = tc.skipped !== undefined;
      const failEl = err ? tc.error : tc.failure;
      const message = failEl?.['@_message'] ?? failEl?.['#text'] ?? undefined;
      const status = toStatus(undefined, fail && !err, err, skip);
      results.push({
        name,
        className,
        status,
        durationMs: Number.isFinite(time) ? time : undefined,
        message: typeof message === 'string' ? message.trim() : undefined,
      });
    }
    for (const sub of asArray(suite.testsuite)) walk(sub, name);
  };

  for (const s of suites) walk(s);

  return {
    source,
    suite: suiteName,
    startedAt: startedAt ?? new Date().toISOString(),
    finishedAt,
    results,
  };
}

export function parseJsonReport(json: string, source = 'json'): TestRun {
  const doc = JSON.parse(json);
  const arr: any[] = Array.isArray(doc) ? doc : doc.results ?? doc.tests ?? doc.cases ?? [];
  const results: TestResult[] = arr.map((r) => {
    const raw = String(r.status ?? (r.passed === false ? 'fail' : r.passed === true ? 'pass' : 'pass')).toLowerCase();
    const status: TestStatus = raw === 'failed' ? 'fail' : (['pass', 'fail', 'error', 'skip', 'retry'] as TestStatus[]).includes(raw as TestStatus) ? (raw as TestStatus) : 'pass';
    return {
      name: String(r.name ?? r.testName ?? 'unknown'),
      className: r.className ?? r.classname ?? undefined,
      file: r.file ?? undefined,
      status,
      durationMs: r.durationMs ?? (r.duration !== undefined ? Number(r.duration) * 1000 : undefined),
      retryOf: r.retryOf ?? undefined,
      message: r.message ?? r.error ?? undefined,
      stack: r.stack ?? undefined,
    };
  });
  return {
    source,
    suite: doc.suite ?? doc.name ?? undefined,
    startedAt: doc.startedAt ?? doc.started_at ?? new Date().toISOString(),
    finishedAt: doc.finishedAt ?? doc.finished_at ?? undefined,
    results,
  };
}

export function parseReport(content: string, filePath: string): TestRun {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.xml')) return parseJunitXml(content, filePath);
  if (lower.endsWith('.json')) return parseJsonReport(content, filePath);
  // sniff
  const trimmed = content.trim();
  if (trimmed.startsWith('<')) return parseJunitXml(content, filePath);
  return parseJsonReport(content, filePath);
}
