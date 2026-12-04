# FlakeLedger

**Local-first ledger that records every test run, detects recurring flaky tests, and ends each report with a single actionable verdict — quarantine or fix — instead of a passive dashboard.**

No external services, no accounts, no SaaS: just SQLite (via `better-sqlite3`), a CLI, and a local web dashboard.

![FlakeLedger dashboard (desktop)](docs/screenshots/desktop.png)

![FlakeLedger dashboard (mobile)](docs/screenshots/mobile.png)

## Why FlakeLedger?

CI dashboards show you *that* tests fail. FlakeLedger tells you *what to do about it* — one verdict per flaky test, every time.

| | FlakeLedger | CI dashboards (e.g. Buildkite/GitHub Actions UI) | Flaky-test tools (e.g. flaky test plugins) |
|---|---|---|---|
| Data | Local SQLite ledger, zero external services | Hosted, per-CI-provider | Usually hosted or per-repo |
| Output | One actionable verdict per flaky test (quarantine / fix) | Pass/fail lists, trends | Flaky lists, often no action |
| Quarantine | Built-in, auto-expiry after N consecutive passes | Rare / manual | Rare |
| CI integration | Exit codes + `--json` for pipelines | Varies | Varies |
| Extensibility | `@flakeledger/core` library, VS Code plugin path | Closed | Closed |

## Features

- Local SQLite ledger of per-test run history (pass / fail / retry)
- Flakiness scoring per test (fail rate, retry-pass rate, streaks) with a clear quarantine/fix threshold
- CLI that ingests JUnit XML or JSON test reports and prints one verdict line per flaky test
- Quarantine list with auto-expiry: quarantined tests re-run and auto-release after N consecutive passes
- Local web dashboard showing flaky tests, trends, and the single recommended action per test
- CI-friendly exit codes and machine-readable JSON output
- Core logic as a separate library (`@flakeledger/core`) so a VS Code plugin can wrap it later

## Install

Requires Node.js 20+.

```bash
npm install
npm run build        # builds dist/ (core library + CLI)
npm run build:web    # builds the dashboard into dist/web
```

## Run

### CLI

```bash
# Ingest a test report (JUnit XML or JSON)
flakeledger ingest samples/sample-junit.xml
flakeledger ingest samples/sample-report.json

# Report flaky tests — one verdict line per flaky test
flakeledger report
flakeledger report --json     # machine-readable
```

Example output:

```
QUARANTINE  flaky-login (auth) — flaky (fail rate 50%, retry-pass 100%) [score 0.40]
```

Both `samples/sample-junit.xml` and `samples/sample-report.json` exercise the quarantine action.

Exit codes (CI-friendly):

| Code | Meaning |
|------|---------|
| 0    | clean — no flaky tests |
| 1    | flaky tests need quarantine/fix |
| 2    | usage error |

Note: `ingest` exits `0` regardless of whether the report contains failures — it only records the report. Flakiness/quarantine decisions are surfaced by `report`, so CI pipelines should gate on `report`, not `ingest`.

`--json` emits `{ summary: { total, flaky, quarantined, clean }, verdicts, quarantine, exitCode }`. On an empty ledger this is `{ summary: { total: 0, flaky: 0, quarantined: 0, clean: true }, verdicts: [], quarantine: [], exitCode: 0 }` — `total: 0` means no runs have been ingested yet, not that everything is clean.

### Dashboard

```bash
npm run build:web
npm run dashboard            # serves on http://localhost:4173 (PORT env to override)
npm run dashboard -- --db ./my.db   # custom ledger path
FLAKELEDGER_DB=./my.db npm run dashboard
```

The dashboard reads the same ledger as the CLI. Default ledger path is `flakeledger.db` in the current working directory (override with `--db <path>` or the `FLAKELEDGER_DB` env var). The default is relative to the directory you start the dashboard from, so run it from the same directory as your CLI commands (or pass `--db`) to avoid silently reading a different ledger.

The dashboard shows summary cards (total / flaky / quarantined / runs), flaky tests ranked by score with a single action button (Quarantine / Fix) and expandable history, the quarantine list with release progress, and recent runs.

API endpoints (same ledger): `GET /api/data`, `GET /api/history?testName=<name>`, `POST /api/quarantine`, `POST /api/release`, `POST /api/sync`.

## Tests

```bash
npm test             # vitest
npm run typecheck
npm run build
```

## Library (@flakeledger/core)

Core logic is UI-agnostic and importable:

```ts
import { Ledger } from '@flakeledger/core';

const ledger = new Ledger('flakeledger.db');
ledger.addRun({ /* TestRun */ });
const verdicts = ledger.getAllVerdicts();
```

## VS Code plugin path

The core is a separate library (`src/core`, exported as `@flakeledger/core`). A VS Code extension can wrap it in a thin layer:

- **Commands**: `flakeledger.ingest`, `flakeledger.report`, `flakeledger.quarantine`
- **Status bar**: flaky count / quarantine count
- **Tree view**: flaky tests ranked by score with quarantine/fix actions

The extension depends only on `@flakeledger/core` (SQLite ledger + scoring + quarantine) and never touches the web dashboard.
