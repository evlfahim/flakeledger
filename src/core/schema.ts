export const SCHEMA_VERSION = 1;

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,
  suite TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  test_name TEXT NOT NULL,
  class_name TEXT,
  file TEXT,
  status TEXT NOT NULL CHECK (status IN ('pass','fail','error','skip','retry')),
  duration_ms REAL,
  retry_of TEXT,
  message TEXT,
  stack TEXT
);

CREATE INDEX IF NOT EXISTS idx_results_test ON results(test_name, class_name);
CREATE INDEX IF NOT EXISTS idx_results_run ON results(run_id);

CREATE TABLE IF NOT EXISTS quarantine (
  test_name TEXT NOT NULL,
  class_name TEXT NOT NULL DEFAULT '',
  quarantined_at TEXT NOT NULL,
  reason TEXT NOT NULL,
  consecutive_passes INTEGER NOT NULL DEFAULT 0,
  auto_release_after INTEGER NOT NULL DEFAULT 3,
  released_at TEXT,
  PRIMARY KEY (test_name, class_name)
);

CREATE TABLE IF NOT EXISTS schema_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;
