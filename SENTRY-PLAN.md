# FlakeLedger

> FlakeLedger is a local-first ledger that records every test run, detects recurring flaky tests, and ends each report with a single actionable verdict (quarantine or fix) instead of a passive dashboard.

Task: FlakeLedger: local-first flaky-test ledger that tracks recurring failures across runs and proposes quarantine/fix; better than CI dashboards by ending in one action, later a VS Code plugin #devtools #vscode #web _(idea from Jarvis)_

## Features
- Local SQLite ledger of per-test run history (pass/fail/retry) with zero external services
- Flakiness scoring per test (fail rate, retry-pass rate, streaks) with a clear quarantine/fix threshold
- CLI that ingests JUnit XML or JSON test reports and prints a one-line verdict per flaky test
- Quarantine list with auto-expiry: quarantined tests re-run and auto-release after N consecutive passes
- Web dashboard (local) showing flaky tests, trends, and the single recommended action per test
- CI-friendly exit codes and machine-readable output (JSON) for pipelines
- Core logic as a separate library (@flakeledger/core) so a VS Code plugin can wrap it later

## Stack
TypeScript/Node (CLI + local web dashboard), SQLite via better-sqlite3, no paid services

## Becoming a plugin
VS Code plugin: wrap @flakeledger/core in a thin extension (commands + status bar + tree view); core stays UI-agnostic

## Steps
- [x] 1. npm init and set up TypeScript, vitest, and a src/core + src/cli + src/web layout
- [x] 2. Define the core types (TestRun, TestResult, FlakyVerdict) and a SQLite schema for runs and quarantine state
- [x] 3. Implement ledger.addRun() and ledger.getHistory() with unit tests
- [x] 4. Implement flakiness scoring (fail rate, retry-pass rate, streaks) with unit tests
- [x] 5. Implement quarantine/release logic: quarantine on threshold, auto-release after N consecutive passes
- [x] 6. Add CLI: flakeledger ingest <report.xml|json> and flakeledger report, printing one verdict line per flaky test
- [x] 7. Add machine-readable JSON output and CI exit codes (0 clean, 1 flaky-quarantine-needed)
- [x] 8. Build local web dashboard (Vite + vanilla TS or React) reading the same SQLite ledger
- [x] 9. Add dashboard view: flaky tests ranked by score with quarantine/fix action button
- [x] 10. Add end-to-end test: sample JUnit XML in, verdict out, quarantine state persisted
- [x] 11. Write README with install, run, ingest, report, dashboard, and VS Code plugin path
- [x] 12. Fix README /api/history param name (testName vs test) and align sample data so the README example shows a quarantine action
- [x] 13. Add --db/env override for the dashboard and document the default ledger path
- [x] 14. Document that ingest exits 0 regardless of failures and that report --json on empty ledger shows total:0
- [ ] 15. Add a sample report exercising the quarantine action and verify dashboard main.ts/README consistency
