/**
 * Spotify API Integration Tests
 *
 * These tests call the REAL Spotify API to verify:
 * 1. Token refresh works with actual credentials
 * 2. Credentials don't have whitespace/formatting issues
 * 3. API responses match expected format
 *
 * Per CLAUDE.md: Real APIs for read-only operations (catches API format changes)
 *
 * IMPORTANT: This test would have caught the production outage caused by
 * a trailing newline in the SPOTIFY_REFRESH_TOKEN env var.
 *
 * CREDENTIALS REQUIRED: These tests FAIL if credentials are missing.
 * See .env.example for required variables.
 */

import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";

const SPOTIFY_TOKEN_URL = "https://accounts.spotify.com/api/token";

// Helper to refresh token - DRY
async function refreshSpotifyToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string
): Promise<Response> {
  return fetch(SPOTIFY_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });
}

describe("Spotify API Integration", () => {
  // Raw env vars - NOT trimmed, so we can test for whitespace issues
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  const refreshToken = process.env.SPOTIFY_REFRESH_TOKEN;

  beforeAll(() => {
    if (!process.env.SPOTIFY_CLIENT_ID) {
      throw new Error("SPOTIFY_CLIENT_ID is required for integration tests. Add it to .env.local");
    }
    if (process.env.SPOTIFY_CLIENT_ID.startsWith("test-")) {
      throw new Error(
        "SPOTIFY_CLIENT_ID cannot be a test placeholder. Use a real value in .env.local"
      );
    }
    if (!process.env.SPOTIFY_CLIENT_SECRET) {
      throw new Error(
        "SPOTIFY_CLIENT_SECRET is required for integration tests. Add it to .env.local"
      );
    }
    if (!process.env.SPOTIFY_REFRESH_TOKEN) {
      throw new Error(
        "SPOTIFY_REFRESH_TOKEN is required for integration tests. Add it to .env.local"
      );
    }
    if (process.env.SPOTIFY_REFRESH_TOKEN.startsWith("test-")) {
      throw new Error(
        "SPOTIFY_REFRESH_TOKEN cannot be a test placeholder. Use a real value in .env.local"
      );
    }
  });

  // Rate limit protection: Spotify has undocumented burst limits
  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve, 2000));
  });

  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("has required environment variables without whitespace", () => {
    // These assertions verify credentials exist AND have no whitespace
    // Would catch the production bug (trailing \n)
    expect(clientId, "SPOTIFY_CLIENT_ID must be set").toBeTruthy();
    expect(clientSecret, "SPOTIFY_CLIENT_SECRET must be set").toBeTruthy();
    expect(refreshToken, "SPOTIFY_REFRESH_TOKEN must be set").toBeTruthy();

    expect(clientId, "SPOTIFY_CLIENT_ID has whitespace").not.toMatch(/\s/);
    expect(clientSecret, "SPOTIFY_CLIENT_SECRET has whitespace").not.toMatch(/\s/);
    expect(refreshToken, "SPOTIFY_REFRESH_TOKEN has whitespace").not.toMatch(/\s/);
  });

  it("refreshes access token with real Spotify API", async () => {
    const response = await refreshSpotifyToken(clientId!, clientSecret!, refreshToken!);

    // This is the key assertion - would fail with 400 if token has whitespace
    expect(response.ok, `Spotify returned ${response.status}`).toBe(true);
    expect(response.status).toBe(200);

    const data = await response.json();

    // Verify response format - specific assertions
    expect(data.access_token).toBeTruthy();
    expect(typeof data.access_token).toBe("string");
    expect(data.access_token.length).toBeGreaterThan(50); // Spotify tokens are long
    expect(data.expires_in).toBeGreaterThan(0);
    expect(data.token_type).toBe("Bearer");
  });

  it("access token has required scopes for Web Playback SDK", async () => {
    const response = await refreshSpotifyToken(clientId!, clientSecret!, refreshToken!);
    expect(response.ok).toBe(true);

    const data = await response.json();
    const scopes = data.scope?.split(" ") || [];

    // Required scopes - these are mandatory, not optional
    expect(scopes, "Missing 'streaming' scope").toContain("streaming");
    expect(scopes, "Missing 'user-read-playback-state' scope").toContain(
      "user-read-playback-state"
    );
    expect(scopes, "Missing 'user-modify-playback-state' scope").toContain(
      "user-modify-playback-state"
    );
  });

  it("rejects malformed refresh token with 400", async () => {
    // Simulate the production bug: token with trailing newline
    const malformedToken = (refreshToken || "definitely-invalid-token") + "\n";

    const response = await refreshSpotifyToken(clientId!, clientSecret!, malformedToken);

    // Spotify MUST reject malformed tokens - this proves the bug
    expect(response.ok).toBe(false);
    expect(response.status).toBe(400);
  });

  describe("Playlist API", () => {
    beforeAll(() => {
      if (!process.env.SPOTIFY_PLAYLIST_ID) {
        throw new Error(
          "SPOTIFY_PLAYLIST_ID is required for playlist integration tests. Add it to .env.local"
        );
      }
    });

    beforeEach(() => {
      vi.resetModules();
    });

    it("fetches playlist tracks with valid structure", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");
      const { tracks, snapshotId } = await getAllPlaylistTracksWithSnapshot();

      // These assertions ALWAYS run
      expect(Array.isArray(tracks)).toBe(true);
      expect(typeof snapshotId).toBe("string");
      expect(snapshotId.length, "snapshotId should not be empty").toBeGreaterThan(0);

      // Playlist MUST have at least one track for meaningful test
      expect(tracks.length, "Playlist is empty - add tracks to test properly").toBeGreaterThan(0);

      // Now we can safely assert on track structure
      const item = tracks[0];
      expect(item).toHaveProperty("added_at");
      expect(item).toHaveProperty("track");
      expect(typeof item.added_at).toBe("string");

      // Track can be null for local files, but if present, verify structure
      if (item.track) {
        expect(item.track).toHaveProperty("name");
        expect(item.track).toHaveProperty("artists");
        expect(typeof item.track.name).toBe("string");
        expect(Array.isArray(item.track.artists)).toBe(true);
      }
    });

    it("fetches playlist snapshot ID", async () => {
      const { getPlaylistSnapshotId } = await import("./spotify");
      const snapshotId = await getPlaylistSnapshotId();

      // Specific assertions that MUST pass
      expect(typeof snapshotId).toBe("string");
      expect(snapshotId.length, "snapshotId should not be empty").toBeGreaterThan(0);
      // Spotify snapshot IDs have a specific format
      expect(snapshotId).toMatch(/^[A-Za-z0-9+/=]+$/);
    });

    it("getCurrentlyPlaying returns valid structure or null", async () => {
      const { getCurrentlyPlaying } = await import("./spotify");
      const result = await getCurrentlyPlaying();

      // This test verifies the function doesn't throw and returns valid type
      // Result is either null OR a valid CurrentlyPlaying object - both are acceptable
      if (result === null) {
        // Explicitly assert null is the value (not undefined, not error)
        expect(result).toBeNull();
      } else {
        // If something IS playing, verify the CurrentlyPlaying structure
        expect(result).toHaveProperty("track");
        expect(result).toHaveProperty("isPlaying");
        expect(result).toHaveProperty("progressMs");
        expect(typeof result.isPlaying).toBe("boolean");
        expect(typeof result.progressMs).toBe("number");
        // Verify track structure
        expect(result.track).toHaveProperty("name");
        expect(result.track).toHaveProperty("artists");
        expect(typeof result.track.name).toBe("string");
        expect(Array.isArray(result.track.artists)).toBe(true);
        expect(result.track.name.length).toBeGreaterThan(0);
      }
    });

    it("fetches playlist info (name and cover)", async () => {
      const { getPlaylistInfo } = await import("./spotify");
      const info = await getPlaylistInfo();

      // Should return info (not null)
      expect(info).not.toBeNull();

      // Verify structure
      expect(info).toHaveProperty("name");
      expect(info).toHaveProperty("cover");
      expect(typeof info!.name).toBe("string");
      expect(info!.name.length).toBeGreaterThan(0);

      // Cover URL should be a valid URL or null
      if (info!.cover) {
        expect(info!.cover).toMatch(/^https?:\/\//);
      }
    });
  });
});
