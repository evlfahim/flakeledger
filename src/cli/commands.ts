import { readFileSync } from 'node:fs';
import { Ledger, parseReport } from '../core/index.js';

export interface CliContext {
  ledgerPath: string;
  json: boolean;
  out: (s: string) => void;
  err: (s: string) => void;
}

export const EXIT_CLEAN = 0;
export const EXIT_FLAKY = 1;
export const EXIT_USAGE = 2;

export function cmdIngest(file: string, ctx: CliContext): number {
  const content = readFileSync(file, 'utf8');
  const run = parseReport(content, file);
  const ledger = new Ledger({ path: ctx.ledgerPath });
  try {
    const id = ledger.addRun(run);
    for (const t of ledger.listTests()) ledger.evaluateAndQuarantine(t.name, t.className);
    ledger.syncAllQuarantine();
    if (ctx.json) {
      ctx.out(JSON.stringify({ runId: id, source: run.source, suite: run.suite ?? null, results: run.results.length }, null, 2));
    } else {
      ctx.out(`ingested run #${id} (${run.results.length} results) from ${run.source}`);
    }
    return EXIT_CLEAN;
  } finally {
    ledger.close();
  }
}

export function cmdReport(ctx: CliContext): number {
  const ledger = new Ledger({ path: ctx.ledgerPath });
  try {
    ledger.syncAllQuarantine();
    const all = ledger.getAllVerdicts();
    const verdicts = all.filter((v) => v.action !== 'ok');
    const quarantine = ledger.getQuarantine(false);
    const exitCode = verdicts.length > 0 ? EXIT_FLAKY : EXIT_CLEAN;

    if (ctx.json) {
      ctx.out(JSON.stringify({
        summary: {
          total: all.length,
          flaky: verdicts.length,
          quarantined: quarantine.length,
          clean: verdicts.length === 0,
        },
        verdicts,
        quarantine,
        exitCode,
      }, null, 2));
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
    return exitCode;
  } finally {
    ledger.close();
  }
}
