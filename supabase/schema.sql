-- =============================================================================
-- Domain Roulette - Supabase Schema
-- =============================================================================
-- Run this in your Supabase SQL Editor to set up the database

-- Registered domains
CREATE TABLE IF NOT EXISTS domains (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  domain TEXT UNIQUE NOT NULL,           -- e.g., "moret.online"
  label TEXT NOT NULL,                   -- e.g., "moret"
  tld TEXT NOT NULL,                     -- e.g., "online"
  cost_usd DECIMAL(10,2) NOT NULL,       -- e.g., 1.99
  registrar TEXT CHECK (registrar IN ('namesilo', 'namecheap')) DEFAULT 'namesilo',
  track_id TEXT UNIQUE NOT NULL,         -- Spotify track ID (UNIQUE for idempotency)
  track_name TEXT NOT NULL,              -- Original track name
  disabled BOOLEAN DEFAULT FALSE,
  redirect_to TEXT DEFAULT NULL,
  -- Vercel integration status
  vercel_domain_added BOOLEAN DEFAULT FALSE,
  vercel_verified BOOLEAN DEFAULT FALSE,
  vercel_nameservers_set BOOLEAN DEFAULT FALSE,
  verification_txt_host TEXT,
  verification_txt_value TEXT,
  verification_attempts INTEGER DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Sync state tracking (single row table)
CREATE TABLE IF NOT EXISTS sync_state (
  id INTEGER PRIMARY KEY DEFAULT 1,
  last_sync_at TIMESTAMPTZ,
  last_snapshot_id TEXT,
  last_track_added_at TIMESTAMPTZ,  -- Only process tracks added AFTER this timestamp
  CONSTRAINT single_row CHECK (id = 1)
);

-- Initialize sync_state with a single row
-- Set last_track_added_at to NOW() to ignore all existing tracks
INSERT INTO sync_state (id, last_sync_at, last_snapshot_id, last_track_added_at)
VALUES (1, NULL, NULL, NOW())
ON CONFLICT (id) DO NOTHING;

-- Daily spend tracking (for budget limits)
CREATE TABLE IF NOT EXISTS daily_spend (
  date DATE PRIMARY KEY,
  total_cost_usd DECIMAL(10,2) DEFAULT 0,
  domain_count INTEGER DEFAULT 0
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_domains_created_at ON domains(created_at);
CREATE INDEX IF NOT EXISTS idx_domains_disabled ON domains(disabled);
CREATE INDEX IF NOT EXISTS idx_domains_track_id ON domains(track_id);
CREATE INDEX IF NOT EXISTS idx_domains_vercel_status ON domains(vercel_domain_added, vercel_verified, vercel_nameservers_set);
CREATE INDEX IF NOT EXISTS idx_domains_registrar ON domains(registrar);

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

-- Playlist history (tracks additions/removals over time)
CREATE TABLE IF NOT EXISTS playlist_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id TEXT NOT NULL,
  track_name TEXT NOT NULL,
  artist TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('added', 'removed')),
  occurred_at TIMESTAMPTZ DEFAULT NOW(),
  snapshot_id TEXT,
  position INTEGER
);

CREATE INDEX IF NOT EXISTS idx_playlist_history_occurred_at ON playlist_history(occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_playlist_history_track_id ON playlist_history(track_id);
CREATE INDEX IF NOT EXISTS idx_playlist_history_action ON playlist_history(action);

-- Enable RLS on playlist_history
ALTER TABLE playlist_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role can manage playlist_history"
  ON playlist_history FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY "Anon can read playlist_history"
  ON playlist_history FOR SELECT
  USING (true);

ALTER PUBLICATION supabase_realtime ADD TABLE playlist_history;

COMMENT ON TABLE playlist_history IS 'Tracks additions/removals from the Spotify playlist over time. Used by dashboard to show playlist change history.';

-- =============================================================================
-- Sync Logs (real-time dashboard logging)
-- =============================================================================

CREATE TABLE IF NOT EXISTS sync_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  timestamp TIMESTAMPTZ DEFAULT NOW(),
  level TEXT NOT NULL CHECK (level IN ('info', 'warn', 'error', 'success')),
  message TEXT NOT NULL,
  metadata JSONB DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_sync_logs_timestamp ON sync_logs(timestamp DESC);

-- Enable Realtime for this table
ALTER PUBLICATION supabase_realtime ADD TABLE sync_logs;

-- Enable RLS on sync_logs
ALTER TABLE sync_logs ENABLE ROW LEVEL SECURITY;

-- Allow anonymous users to read logs (for dashboard display)
CREATE POLICY "Allow public read" ON sync_logs
  FOR SELECT TO anon
  USING (true);

-- Service role can do everything (for server-side inserts from /api/sync)
CREATE POLICY "Allow service role full access" ON sync_logs
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- Optimized cleanup: only runs when count > 1100 (100 buffer above 1000 limit)
CREATE OR REPLACE FUNCTION cleanup_old_sync_logs()
RETURNS TRIGGER AS $$
DECLARE
  log_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO log_count FROM sync_logs;
  IF log_count > 1100 THEN
    DELETE FROM sync_logs
    WHERE id IN (
      SELECT id FROM sync_logs
      ORDER BY timestamp ASC
      LIMIT (log_count - 1000)
    );
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_cleanup_sync_logs
AFTER INSERT ON sync_logs
FOR EACH ROW
WHEN (pg_trigger_depth() = 0)
EXECUTE FUNCTION cleanup_old_sync_logs();

-- =============================================================================
-- Playlist Cache (avoid Spotify rate limits)
-- =============================================================================

CREATE TABLE IF NOT EXISTS playlist_cache (
  id TEXT PRIMARY KEY DEFAULT 'current',
  tracks JSONB NOT NULL DEFAULT '[]'::jsonb,
  snapshot_id TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE playlist_cache ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role can manage playlist_cache"
  ON playlist_cache
  FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY "Anon can read playlist_cache"
  ON playlist_cache
  FOR SELECT
  USING (true);

COMMENT ON TABLE playlist_cache IS 'Cached Spotify playlist data. Updated by sync job every 5 minutes. Read by page.tsx and /api/status to avoid hitting Spotify rate limits.';

-- =============================================================================
-- Spotify Tokens (automatic token rotation)
-- =============================================================================

CREATE TABLE IF NOT EXISTS spotify_tokens (
  id TEXT PRIMARY KEY DEFAULT 'singleton',
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE spotify_tokens ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role only" ON spotify_tokens
  FOR ALL USING (auth.role() = 'service_role');

COMMENT ON TABLE spotify_tokens IS 'Stores Spotify OAuth tokens with automatic rotation support';
