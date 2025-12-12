-- Migration: Add playlist_cache table
-- Purpose: Cache Spotify playlist data to avoid rate limiting
-- The sync job writes to this table, and all user-facing code reads from it

CREATE TABLE IF NOT EXISTS playlist_cache (
  id TEXT PRIMARY KEY DEFAULT 'current',
  tracks JSONB NOT NULL DEFAULT '[]'::jsonb,
  snapshot_id TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE playlist_cache ENABLE ROW LEVEL SECURITY;

-- Allow service role full access
CREATE POLICY "Service role can manage playlist_cache"
  ON playlist_cache
  FOR ALL
  USING (auth.role() = 'service_role');

-- Allow anon to read (for client-side if needed)
CREATE POLICY "Anon can read playlist_cache"
  ON playlist_cache
  FOR SELECT
  USING (true);

-- Add comment for documentation
COMMENT ON TABLE playlist_cache IS 'Cached Spotify playlist data. Updated by sync job every 5 minutes. Read by page.tsx and /api/status to avoid hitting Spotify rate limits.';
