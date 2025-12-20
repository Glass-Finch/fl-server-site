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
