-- Keep the complete pre-upgrade journal independently of the application replay.
CREATE TABLE IF NOT EXISTS sync_batches_before_v2 AS SELECT * FROM sync_batches;
