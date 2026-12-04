import { readFileSync } from 'node:fs';
import { Ledger, parseReport } from '../core/index.js';

export interface CliContext {
  ledgerPath: string;
  json: boolean;
  out: (s: string) => void;
  err: (s: string) => void;
}

export function cmdIngest(file: string, ctx: CliContext): number {
  const content = readFileSync(file, 'utf8');
  const run = parseReport(content, file);
  const ledger = new Ledger({ path: ctx.ledgerPath });
  try {
    const id = ledger.addRun(run);
    ledger.syncAllQuarantine();
    if (ctx.json) {
      ctx.out(JSON.stringify({ runId: id, source: run.source, suite: run.suite, results: run.results.length }, null, 2));
    } else {
      ctx.out(`ingested run #${id} (${run.results.length} results) from ${run.source}`);
    }
    return 0;
  } finally {
    ledger.close();
  }
}

export function cmdReport(ctx: CliContext): number {
  const ledger = new Ledger({ path: ctx.ledgerPath });
  try {
    ledger.syncAllQuarantine();
    const verdicts = ledger.getAllVerdicts().filter((v) => v.action !== 'ok');
    const quarantine = ledger.getQuarantine(false);
    if (ctx.json) {
      ctx.out(JSON.stringify({ verdicts, quarantine }, null, 2));
    } else {
      if (verdicts.length === 0) {
        ctx.out('No flaky tests.');
      } else {
        for (const v of verdicts) {
          ctx.out(`${v.action.toUpperCase().padEnd(11)} ${v.testName}${v.className ? ` (${v.className})` : ''} — ${v.reason} [score ${v.score.toFixed(2)}]`);
        }
      }
      if (quarantine.length > 0) {
        ctx.out('');
        ctx.out('Quarantined:');
        for (const q of quarantine) {
          ctx.out(`  ${q.testName}${q.className ? ` (${q.className})` : ''} — ${q.reason} (${q.consecutivePasses}/${q.autoReleaseAfter} passes)`);
        }
      }
    }
    return verdicts.length > 0 ? 1 : 0;
  } finally {
    ledger.close();
  }
}
