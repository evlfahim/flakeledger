import { describe, it, expect } from 'vitest';
import { parseJunitXml, parseJsonReport } from './parser.js';

describe('parser', () => {
  it('parses JUnit XML', () => {
    const xml = `<?xml version="1.0"?><testsuites><testsuite name="suite" timestamp="2026-01-01T00:00:00Z"><testcase classname="a.b" name="test1" time="0.1"><failure message="boom">stack</failure></testcase><testcase classname="a.b" name="test2" time="0.2"/></testsuite></testsuites>`;
    const run = parseJunitXml(xml);
    expect(run.results).toHaveLength(2);
    expect(run.results[0].status).toBe('fail');
    expect(run.results[0].message).toBe('boom');
    expect(run.results[1].status).toBe('pass');
  });

  it('parses JSON report', () => {
    const json = JSON.stringify({ suite: 's', results: [{ name: 't1', status: 'fail', durationMs: 10 }, { name: 't2', passed: true }] });
    const run = parseJsonReport(json);
    expect(run.results).toHaveLength(2);
    expect(run.results[0].status).toBe('fail');
    expect(run.results[1].status).toBe('pass');
  });
});
