import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Ledger } from './ledger.js';

describe('Ledger', () => {
  let ledger: Ledger;
  beforeEach(() => { ledger = new Ledger(); });
  afterEach(() => { ledger.close(); });

  it('addRun inserts a run and its results, returning the run id', () => {
    const id = ledger.addRun({
      source: 'junit.xml',
      suite: 'unit',
      startedAt: '2026-12-05T00:00:00Z',
      results: [
        { name: 'a', status: 'pass', durationMs: 10 },
        { name: 'b', status: 'fail', message: 'boom' },
      ],
    });
    expect(id).toBeGreaterThan(0);
    expect(ledger.getRuns()).toHaveLength(1);
    expect(ledger.getHistory('a')).toHaveLength(1);
    expect(ledger.getHistory('b')[0].message).toBe('boom');
  });

  it('getHistory returns results across runs in order', () => {
    ledger.addRun({ source: 'json', startedAt: '2026-12-05T00:00:00Z', results: [{ name: 'a', status: 'fail' }] });
    ledger.addRun({ source: 'json', startedAt: '2026-12-05T01:00:00Z', results: [{ name: 'a', status: 'pass' }] });
    const history = ledger.getHistory('a');
    expect(history.map((r) => r.status)).toEqual(['fail', 'pass']);
  });

  it('getHistory filters by className when provided', () => {
    ledger.addRun({
      source: 'json',
      startedAt: '2026-12-05T00:00:00Z',
      results: [
        { name: 'a', className: 'Foo', status: 'pass' },
        { name: 'a', className: 'Bar', status: 'fail' },
      ],
    });
    expect(ledger.getHistory('a', 'Foo')).toHaveLength(1);
    expect(ledger.getHistory('a', 'Bar')[0].status).toBe('fail');
    expect(ledger.getHistory('a')).toHaveLength(2);
  });

  it('rejects invalid runs', () => {
    expect(() => ledger.addRun({ source: '', startedAt: 'x', results: [] })).toThrow();
    expect(() => ledger.addRun({ source: 'x', startedAt: '', results: [] })).toThrow();
    expect(() => ledger.addRun({ source: 'x', startedAt: 'y', results: [{ name: '', status: 'pass' }] })).toThrow();
  });
});
