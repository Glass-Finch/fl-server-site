-- Playlist history table for tracking additions/removals over time (Issue #175)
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

-- Indexes for efficient queries
CREATE INDEX IF NOT EXISTS idx_playlist_history_occurred_at ON playlist_history(occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_playlist_history_track_id ON playlist_history(track_id);
CREATE INDEX IF NOT EXISTS idx_playlist_history_action ON playlist_history(action);

-- Enable RLS
ALTER TABLE playlist_history ENABLE ROW LEVEL SECURITY;

-- Service role full access
CREATE POLICY "Service role can manage playlist_history"
  ON playlist_history FOR ALL
  USING (auth.role() = 'service_role');

-- Anon read access (for dashboard)
CREATE POLICY "Anon can read playlist_history"
  ON playlist_history FOR SELECT
  USING (true);

-- Enable Realtime for dashboard updates (matches sync_logs pattern)
ALTER PUBLICATION supabase_realtime ADD TABLE playlist_history;

COMMENT ON TABLE playlist_history IS 'Tracks additions/removals from the Spotify playlist over time. Used by dashboard to show playlist change history.';
