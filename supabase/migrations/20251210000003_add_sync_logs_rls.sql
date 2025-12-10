-- Add RLS policies to sync_logs table
-- This fixes Issue #9: Log panel empty and not updating
--
-- Problem: The sync_logs table had no RLS policies, so the anonymous key
-- (used by browser clients) could not read logs, causing the LogPanel to be empty.

-- Enable RLS on sync_logs
ALTER TABLE sync_logs ENABLE ROW LEVEL SECURITY;

-- Allow anonymous users to read logs (for dashboard display)
-- This is safe because sync_logs contain only operational data, no sensitive info
CREATE POLICY "Allow public read" ON sync_logs
  FOR SELECT TO anon
  USING (true);

-- Service role can do everything (for server-side inserts from /api/sync)
CREATE POLICY "Allow service role full access" ON sync_logs
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
