CREATE TABLE sync_batches (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  owner TEXT NOT NULL,
  operation TEXT NOT NULL,
  payload TEXT NOT NULL,
  recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (owner, operation)
);
--> statement-breakpoint
CREATE INDEX sync_owner_cursor ON sync_batches (owner, seq);
