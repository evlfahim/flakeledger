# Changelog

## 0.1.0

Initial release.

- Local SQLite ledger of per-test run history (pass / fail / retry)
- Flakiness scoring per test (fail rate, retry-pass rate, streaks) with a quarantine/fix threshold
- CLI: `flakeledger ingest <report.xml|json>` and `flakeledger report` (one verdict line per flaky test)
- Quarantine list with auto-expiry after N consecutive passes
- Local web dashboard (Vite + vanilla TS) with flaky tests ranked by score and a single recommended action per test
- CI-friendly exit codes (0 clean, 1 flaky-quarantine-needed, 2 usage error) and `--json` machine-readable output
- `@flakeledger/core` library split for a future VS Code plugin
