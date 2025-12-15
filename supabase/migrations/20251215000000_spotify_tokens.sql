-- Spotify Token Storage
-- Stores access and refresh tokens to handle automatic token rotation
-- Addresses issue #81: Spotify refresh token expires too frequently

-- Create spotify_tokens table
CREATE TABLE IF NOT EXISTS spotify_tokens (
  id TEXT PRIMARY KEY DEFAULT 'singleton',
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable Row Level Security
ALTER TABLE spotify_tokens ENABLE ROW LEVEL SECURITY;

-- Only service role can access tokens (no public access)
CREATE POLICY "Service role only" ON spotify_tokens
  FOR ALL USING (auth.role() = 'service_role');

-- Add comment for documentation
COMMENT ON TABLE spotify_tokens IS 'Stores Spotify OAuth tokens with automatic rotation support';
