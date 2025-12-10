-- Optimize sync_logs cleanup trigger
-- The original trigger ran an expensive sub-query on EVERY insert
-- This new version only cleans up when count exceeds threshold (1100)

-- Drop existing trigger and function
DROP TRIGGER IF EXISTS trigger_cleanup_sync_logs ON sync_logs;
DROP FUNCTION IF EXISTS cleanup_old_sync_logs();

-- New efficient cleanup: only runs when count > 1100 (100 buffer above 1000 limit)
CREATE OR REPLACE FUNCTION cleanup_old_sync_logs()
RETURNS TRIGGER AS $$
DECLARE
  log_count INTEGER;
BEGIN
  -- Quick count check (uses index)
  SELECT COUNT(*) INTO log_count FROM sync_logs;

  -- Only cleanup when we exceed threshold (reduces frequency by ~100x)
  IF log_count > 1100 THEN
    DELETE FROM sync_logs
    WHERE id IN (
      SELECT id FROM sync_logs
      ORDER BY timestamp ASC
      LIMIT (log_count - 1000)  -- Delete oldest to get back to 1000
    );
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger with WHEN condition to skip unnecessary executions
CREATE TRIGGER trigger_cleanup_sync_logs
AFTER INSERT ON sync_logs
FOR EACH ROW
WHEN (pg_trigger_depth() = 0)  -- Prevent recursive triggers
EXECUTE FUNCTION cleanup_old_sync_logs();
