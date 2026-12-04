#!/usr/bin/env node
import { cmdIngest, cmdReport, EXIT_USAGE } from './commands.js';

const args = process.argv.slice(2);
const cmd = args[0];

let ledgerPath = process.env.FLAKELEDGER_DB ?? 'flakeledger.db';
let json = false;
const rest: string[] = [];
for (let i = 1; i < args.length; i++) {
  const a = args[i];
  if (a === '--json') json = true;
  else if (a === '--db') ledgerPath = args[++i];
  else if (a.startsWith('--db=')) ledgerPath = a.slice(5);
  else rest.push(a);
}

const ctx = {
  ledgerPath,
  json,
  out: (s: string) => console.log(s),
  err: (s: string) => console.error(s),
};

function usage(): never {
  console.error('Usage: flakeledger <ingest <report.xml|json>|report> [--db <path>] [--json]');
  process.exit(EXIT_USAGE);
}

let code = EXIT_USAGE;
try {
  if (cmd === 'ingest') {
    const file = rest[0];
    if (!file) usage();
    code = cmdIngest(file, ctx);
  } else if (cmd === 'report') {
    code = cmdReport(ctx);
  } else {
    usage();
  }
} catch (e: any) {
  console.error(`error: ${e.message}`);
  code = EXIT_USAGE;
}
process.exit(code);
