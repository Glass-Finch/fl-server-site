-- Sync lock (prevents concurrent sync operations)
CREATE TABLE IF NOT EXISTS sync_locks (
  id TEXT PRIMARY KEY DEFAULT 'sync',
  locked_at TIMESTAMPTZ,
  locked_by TEXT
);

-- Initialize sync_locks with unlocked state
INSERT INTO sync_locks (id, locked_at, locked_by)
VALUES ('sync', NULL, NULL)
ON CONFLICT (id) DO NOTHING;
