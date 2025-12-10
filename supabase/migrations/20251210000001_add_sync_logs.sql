-- Sync logs table for real-time dashboard logging
CREATE TABLE IF NOT EXISTS sync_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  timestamp TIMESTAMPTZ DEFAULT NOW(),
  level TEXT NOT NULL CHECK (level IN ('info', 'warn', 'error', 'success')),
  message TEXT NOT NULL,
  metadata JSONB DEFAULT '{}'::jsonb
);

-- Index for efficient timestamp-based queries
CREATE INDEX IF NOT EXISTS idx_sync_logs_timestamp ON sync_logs(timestamp DESC);

-- Enable Realtime for this table
ALTER PUBLICATION supabase_realtime ADD TABLE sync_logs;

-- Auto-cleanup: keep only last 1000 logs (optional trigger)
CREATE OR REPLACE FUNCTION cleanup_old_sync_logs()
RETURNS TRIGGER AS $$
BEGIN
  DELETE FROM sync_logs
  WHERE id IN (
    SELECT id FROM sync_logs
    ORDER BY timestamp DESC
    OFFSET 1000
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_cleanup_sync_logs
AFTER INSERT ON sync_logs
FOR EACH STATEMENT
EXECUTE FUNCTION cleanup_old_sync_logs();