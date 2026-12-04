# FlakeLedger

Local-first ledger that records every test run, detects recurring flaky tests, and ends each report with a single actionable verdict (**quarantine** or **fix**) instead of a passive dashboard.

No external services — just SQLite (via `better-sqlite3`) and a local web dashboard.

## Install

```bash
npm install
npm run build        # builds dist/ (core library + CLI)
npm run build:web    # builds the dashboard into dist/web
```

Requires Node.js 20+.

## CLI

The CLI is exposed as `flakeledger` (via the `bin` entry) or run with `npm run cli --`.

### Ingest a test report

```bash
flakeledger ingest samples/sample-junit.xml   # JUnit XML
flakeledger ingest samples/sample-report.json # JSON
# custom ledger path:
flakeledger ingest report.xml --db ./my.db
```

Supports JUnit XML (`<testsuite>`/`<testcase>` with `<failure>`/`<error>`/`<flaky>`) and JSON reports. Ingesting also evaluates flakiness and creates quarantine entries automatically.

Note: `ingest` exits `0` regardless of whether the report contains failures — it only reports that the report was parsed and recorded. Flakiness/quarantine decisions are surfaced by `report` (exit `1` when flaky tests need action), so CI pipelines should gate on `report`, not `ingest`.

### Report

```bash
flakeledger report            # one verdict line per flaky test
flakeledger report --json     # machine-readable output
```

Example output:

```
QUARANTINE  flaky-login (auth) — flaky (fail rate 50%, retry-pass 100%) [score 0.40]
```

Both `samples/sample-junit.xml` and `samples/sample-report.json` exercise the quarantine action (`flaky-login`, fail rate 50%, score 0.35–0.40).

Exit codes (CI-friendly):

| Code | Meaning |
|------|---------|
| 0    | clean — no flaky tests |
| 1    | flaky tests need quarantine/fix |
| 2    | usage error |

`--json` emits `{ summary: { total, flaky, quarantined, clean }, verdicts, quarantine, exitCode }`. On an empty ledger this is `{ summary: { total: 0, flaky: 0, quarantined: 0, clean: true }, verdicts: [], quarantine: [], exitCode: 0 }` — `total: 0` means no runs have been ingested yet, not that everything is clean.

### Quarantine

Quarantined tests re-run and auto-release after N consecutive passes (`ledger.syncAllQuarantine()`, run automatically on ingest/report). Quarantine state persists in the SQLite ledger.

## Dashboard

```bash
npm run build:web
npm run dashboard            # serves on http://localhost:4173 (PORT env to override)
npm run dashboard -- --db ./my.db   # custom ledger path
FLAKELEDGER_DB=./my.db npm run dashboard
```

The dashboard reads the same ledger as the CLI. Default ledger path is `flakeledger.db` in the current working directory (override with `--db <path>` or the `FLAKELEDGER_DB` env var). The default is relative to the directory you start the dashboard from, so run it from the same directory as your CLI commands (or pass `--db`) to avoid silently reading a different ledger.

The dashboard shows:
- summary cards (total / flaky / quarantined / runs)
- flaky tests ranked by score with a single action button (Quarantine / Fix) and expandable history
- quarantine list with release progress
- recent runs

API endpoints (same ledger): `GET /api/data`, `GET /api/history?testName=<name>`, `POST /api/quarantine`, `POST /api/release`, `POST /api/sync`.

## Library (@flakeledger/core)

Core logic is UI-agnostic and importable:

```ts
import { Ledger } from '@flakeledger/core';

const ledger = new Ledger('flakeledger.db');
ledger.addRun({ /* TestRun */ });
const verdicts = ledger.getAllVerdicts();
```

## Development

```bash
npm test             # vitest
npm run typecheck
npm run build
```

## VS Code plugin path

The core is a separate library (`src/core`, exported as `@flakeledger/core`). A VS Code extension can wrap it in a thin layer:

- **Commands**: `flakeledger.ingest`, `flakeledger.report`, `flakeledger.quarantine`
- **Status bar**: flaky count / quarantine count
- **Tree view**: flaky tests ranked by score with quarantine/fix actions

The extension depends only on `@flakeledger/core` (SQLite ledger + scoring + quarantine) and never touches the web dashboard.
