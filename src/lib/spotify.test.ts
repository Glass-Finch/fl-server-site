/**
 * Spotify API Client Unit Tests
 *
 * Tests for Spotify API operations with mocked fetch.
 * Critical tests for getAllPlaylistTracksWithSnapshot which handles:
 * - Fetching playlist tracks and snapshot_id
 * - Pagination handling
 * - Error handling for rate limits and auth errors
 *
 * Issue #131: Added Supabase mocks for token storage
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mock Supabase functions (Issue #131)
vi.mock("./supabase", () => ({
  getSpotifyTokens: vi.fn(),
  saveSpotifyTokens: vi.fn(),
}));

import { getSpotifyTokens, saveSpotifyTokens } from "./supabase";

const mockGetSpotifyTokens = vi.mocked(getSpotifyTokens);
const mockSaveSpotifyTokens = vi.mocked(saveSpotifyTokens);

// Mock global fetch
const mockFetch = vi.fn();
global.fetch = mockFetch;

describe("spotify", () => {
  beforeEach(async () => {
    vi.unstubAllEnvs();
    vi.stubEnv("SPOTIFY_CLIENT_ID", "test-client-id");
    vi.stubEnv("SPOTIFY_CLIENT_SECRET", "test-client-secret");
    vi.stubEnv("SPOTIFY_REFRESH_TOKEN", "test-refresh-token");
    vi.stubEnv("SPOTIFY_PLAYLIST_ID", "test-playlist-id");

    // Reset modules to clear cached token
    vi.resetModules();
    mockFetch.mockReset();

    // Default Supabase mocks: no stored token, save succeeds
    mockGetSpotifyTokens.mockResolvedValue(null);
    mockSaveSpotifyTokens.mockResolvedValue();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // Helper to mock successful token refresh
  const mockTokenRefresh = () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          access_token: "test-access-token",
          expires_in: 3600,
        }),
    });
  };

  // Helper to create a playlist track fixture
  const createTrackFixture = (id: string, addedAt: string) => ({
    added_at: addedAt,
    track: {
      id,
      name: `Track ${id}`,
      artists: [{ name: "Test Artist" }],
      album: { name: "Test Album" },
      external_urls: { spotify: `https://open.spotify.com/track/${id}` },
    },
  });

  describe("getAllPlaylistTracksWithSnapshot", () => {
    it("returns tracks and snapshotId on success", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      // Mock token refresh
      mockTokenRefresh();

      // Mock playlist response with tracks
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "snap_abc123",
            tracks: {
              items: [
                createTrackFixture("track1", "2025-12-10T10:00:00Z"),
                createTrackFixture("track2", "2025-12-09T10:00:00Z"),
              ],
              next: null,
            },
          }),
      });

      const result = await getAllPlaylistTracksWithSnapshot();

      expect(result.snapshotId).toBe("snap_abc123");
      expect(result.tracks).toHaveLength(2);
      // Should be sorted descending by added_at
      expect(result.tracks[0].track?.id).toBe("track1");
      expect(result.tracks[1].track?.id).toBe("track2");
    });

    it("reads the February 2026 shape, where tracks is items and track is item", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");
      mockTokenRefresh();

      const older = createTrackFixture("older", "2026-12-01T10:00:00Z");
      const newer = createTrackFixture("newer", "2026-12-20T10:00:00Z");
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "snap_new",
            items: {
              items: [
                { added_at: older.added_at, item: older.track },
                { added_at: newer.added_at, item: newer.track },
              ],
              next: null,
            },
          }),
      });

      const result = await getAllPlaylistTracksWithSnapshot();

      expect(result.snapshotId).toBe("snap_new");
      expect(result.tracks.map((t) => t.track?.id)).toEqual(["newer", "older"]);
      expect(result.tracks[0].track?.name).toBe("Track newer");
    });

    it("asks for the playlist with no fields filter, so either shape comes back", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");
      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ snapshot_id: "s", items: { items: [], next: null } }),
      });

      await getAllPlaylistTracksWithSnapshot("abc");

      expect(mockFetch.mock.calls[1][0]).toBe("https://api.spotify.com/v1/playlists/abc");
    });

    it("explains itself when Spotify sends the playlist without its songs", async () => {
      const { getAllPlaylistTracksWithSnapshot, PLAYLIST_CONTENTS_WITHHELD } =
        await import("./spotify");
      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ snapshot_id: "snap_meta", name: "Someone else's list" }),
      });

      await expect(getAllPlaylistTracksWithSnapshot()).rejects.toThrow(PLAYLIST_CONTENTS_WITHHELD);
    });

    it("handles empty playlist (0 tracks)", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "empty_snap",
            tracks: {
              items: [],
              next: null,
            },
          }),
      });

      const result = await getAllPlaylistTracksWithSnapshot();

      expect(result.snapshotId).toBe("empty_snap");
      expect(result.tracks).toHaveLength(0);
    });

    it("handles pagination (>50 tracks)", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      mockTokenRefresh();

      // First page of 50 tracks
      const page1Tracks = Array.from({ length: 50 }, (_, i) =>
        createTrackFixture(
          `track${i + 1}`,
          `2025-12-${String(10 - Math.floor(i / 10)).padStart(2, "0")}T10:00:00Z`
        )
      );

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "paginated_snap",
            tracks: {
              items: page1Tracks,
              next: "https://api.spotify.com/v1/playlists/test/tracks?offset=50",
            },
          }),
      });

      // Second page of 25 tracks
      const page2Tracks = Array.from({ length: 25 }, (_, i) =>
        createTrackFixture(`track${i + 51}`, `2025-12-01T10:00:00Z`)
      );

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            items: page2Tracks,
            next: null,
          }),
      });

      const result = await getAllPlaylistTracksWithSnapshot();

      expect(result.snapshotId).toBe("paginated_snap");
      expect(result.tracks).toHaveLength(75);
    });

    it("throws on Spotify 429 rate limit", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 429,
        text: () => Promise.resolve("Rate limit exceeded"),
      });

      await expect(getAllPlaylistTracksWithSnapshot()).rejects.toThrow(
        "Spotify API error: 429 Rate limit exceeded"
      );
    });

    it("retries once on 401 and succeeds (Issue #81)", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      // First attempt: token refresh + 401
      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: () => Promise.resolve("Unauthorized"),
      });

      // Retry attempt: token refresh again + success
      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "retry_success_snap",
            tracks: { items: [], next: null },
          }),
      });

      const result = await getAllPlaylistTracksWithSnapshot();
      expect(result.snapshotId).toBe("retry_success_snap");
    });

    it("throws on Spotify 401 auth error after retry exhausted", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      // First attempt: token refresh + 401
      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: () => Promise.resolve("Unauthorized"),
      });

      // Retry attempt (Issue #81): token refresh again + still 401
      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: () => Promise.resolve("Unauthorized"),
      });

      await expect(getAllPlaylistTracksWithSnapshot()).rejects.toThrow(
        "Spotify API error: 401 Unauthorized"
      );
    });

    it("throws when SPOTIFY_PLAYLIST_ID is missing", async () => {
      vi.stubEnv("SPOTIFY_PLAYLIST_ID", "");
      vi.resetModules();

      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      await expect(getAllPlaylistTracksWithSnapshot()).rejects.toThrow(
        "Missing SPOTIFY_PLAYLIST_ID"
      );
    });

    it("uses provided playlistId instead of env var", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "custom_snap",
            tracks: { items: [], next: null },
          }),
      });

      await getAllPlaylistTracksWithSnapshot("custom-playlist-id");

      // Verify the custom playlist ID was used in the URL
      const playlistCall = mockFetch.mock.calls.find(
        (call) => typeof call[0] === "string" && call[0].includes("custom-playlist-id")
      );
      expect(playlistCall).toBeDefined();
    });

    it("sorts tracks by added_at descending", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "sort_snap",
            tracks: {
              items: [
                createTrackFixture("oldest", "2025-01-01T00:00:00Z"),
                createTrackFixture("newest", "2025-12-31T23:59:59Z"),
                createTrackFixture("middle", "2025-06-15T12:00:00Z"),
              ],
              next: null,
            },
          }),
      });

      const result = await getAllPlaylistTracksWithSnapshot();

      expect(result.tracks[0].track?.id).toBe("newest");
      expect(result.tracks[1].track?.id).toBe("middle");
      expect(result.tracks[2].track?.id).toBe("oldest");
    });

    it("handles tracks with null track property (local files)", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "null_track_snap",
            tracks: {
              items: [
                { added_at: "2025-12-10T00:00:00Z", track: null },
                createTrackFixture("real_track", "2025-12-09T00:00:00Z"),
              ],
              next: null,
            },
          }),
      });

      const result = await getAllPlaylistTracksWithSnapshot();

      expect(result.tracks).toHaveLength(2);
      expect(result.tracks[0].track).toBeNull();
      expect(result.tracks[1].track?.id).toBe("real_track");
    });

    it("handles rate limit during pagination", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      mockTokenRefresh();

      // First page succeeds
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "partial_snap",
            tracks: {
              items: [createTrackFixture("track1", "2025-12-10T00:00:00Z")],
              next: "https://api.spotify.com/v1/playlists/test/tracks?offset=50",
            },
          }),
      });

      // Second page hits rate limit
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 429,
        text: () => Promise.resolve("Rate limit exceeded during pagination"),
      });

      await expect(getAllPlaylistTracksWithSnapshot()).rejects.toThrow(
        "Spotify API error: 429 Rate limit exceeded during pagination"
      );
    });
  });

  describe("getAllPlaylistTracks", () => {
    it("returns only tracks array (not snapshotId)", async () => {
      const { getAllPlaylistTracks } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "snap_for_tracks_only",
            tracks: {
              items: [createTrackFixture("track1", "2025-12-10T00:00:00Z")],
              next: null,
            },
          }),
      });

      const result = await getAllPlaylistTracks();

      expect(Array.isArray(result)).toBe(true);
      expect(result).toHaveLength(1);
      expect(result[0].track?.id).toBe("track1");
    });
  });

  describe("getPlaylist", () => {
    it("returns playlist response with snapshot_id and tracks", async () => {
      const { getPlaylist } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "playlist_snap",
            tracks: {
              items: [createTrackFixture("track1", "2025-12-10T00:00:00Z")],
              total: 1,
              next: null,
            },
          }),
      });

      const result = await getPlaylist();

      expect(result.snapshot_id).toBe("playlist_snap");
      expect(result.tracks.items).toHaveLength(1);
      expect(result.tracks.total).toBe(1);
    });

    it("throws when SPOTIFY_PLAYLIST_ID is missing", async () => {
      vi.stubEnv("SPOTIFY_PLAYLIST_ID", "");
      vi.resetModules();

      const { getPlaylist } = await import("./spotify");

      await expect(getPlaylist()).rejects.toThrow("Missing SPOTIFY_PLAYLIST_ID");
    });
  });

  describe("getPlaylistSnapshotId", () => {
    it("returns only the snapshot_id", async () => {
      const { getPlaylistSnapshotId } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "just_snap_id",
          }),
      });

      const result = await getPlaylistSnapshotId();

      expect(result).toBe("just_snap_id");
    });

    it("throws when SPOTIFY_PLAYLIST_ID is missing", async () => {
      vi.stubEnv("SPOTIFY_PLAYLIST_ID", "");
      vi.resetModules();

      const { getPlaylistSnapshotId } = await import("./spotify");

      await expect(getPlaylistSnapshotId()).rejects.toThrow("Missing SPOTIFY_PLAYLIST_ID");
    });
  });

  describe("getPlaylistId", () => {
    it("returns playlist ID from env", async () => {
      const { getPlaylistId } = await import("./spotify");

      const result = getPlaylistId();

      expect(result).toBe("test-playlist-id");
    });

    it("throws when SPOTIFY_PLAYLIST_ID is missing", async () => {
      vi.stubEnv("SPOTIFY_PLAYLIST_ID", "");
      vi.resetModules();

      const { getPlaylistId } = await import("./spotify");

      expect(() => getPlaylistId()).toThrow("Missing SPOTIFY_PLAYLIST_ID");
    });
  });

  describe("token refresh", () => {
    it("throws when credentials are missing", async () => {
      vi.stubEnv("SPOTIFY_CLIENT_ID", "");
      vi.resetModules();

      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      await expect(getAllPlaylistTracksWithSnapshot()).rejects.toThrow(
        "Missing Spotify credentials"
      );
    });

    it("throws on token refresh failure", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        text: () => Promise.resolve("Invalid refresh token"),
      });

      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      await expect(getAllPlaylistTracksWithSnapshot()).rejects.toThrow(
        "Failed to refresh Spotify token: 400 Invalid refresh token"
      );
    });

    it("caches token and reuses it", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      // First call - token refresh + playlist fetch
      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "snap1",
            tracks: { items: [], next: null },
          }),
      });

      await getAllPlaylistTracksWithSnapshot();

      // Second call - should reuse cached token, only playlist fetch
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "snap2",
            tracks: { items: [], next: null },
          }),
      });

      await getAllPlaylistTracksWithSnapshot();

      // Token refresh should only be called once
      const tokenCalls = mockFetch.mock.calls.filter(
        (call) => typeof call[0] === "string" && call[0].includes("accounts.spotify.com/api/token")
      );
      expect(tokenCalls).toHaveLength(1);
    });
  });

  describe("whitespace handling (production bug fix)", () => {
    it("trims trailing newline from refresh token env var", async () => {
      vi.stubEnv("SPOTIFY_REFRESH_TOKEN", "test-refresh-token\n");
      vi.resetModules();

      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
          }),
      });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "snap1",
            tracks: { items: [], next: null },
          }),
      });

      await getAllPlaylistTracksWithSnapshot();

      const tokenCall = mockFetch.mock.calls.find(
        (call) => typeof call[0] === "string" && call[0].includes("accounts.spotify.com/api/token")
      );
      const body = tokenCall![1].body as URLSearchParams;
      expect(body.get("refresh_token")).toBe("test-refresh-token");
    });

    it("trims whitespace from client credentials", async () => {
      vi.stubEnv("SPOTIFY_CLIENT_ID", "  test-client-id  ");
      vi.stubEnv("SPOTIFY_CLIENT_SECRET", "test-client-secret\n");
      vi.resetModules();

      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
          }),
      });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "snap1",
            tracks: { items: [], next: null },
          }),
      });

      await getAllPlaylistTracksWithSnapshot();

      const tokenCall = mockFetch.mock.calls.find(
        (call) => typeof call[0] === "string" && call[0].includes("accounts.spotify.com/api/token")
      );
      const headers = tokenCall![1].headers as Record<string, string>;
      // Base64 of "test-client-id:test-client-secret" (trimmed values)
      const expectedAuth = Buffer.from("test-client-id:test-client-secret").toString("base64");
      expect(headers.Authorization).toBe(`Basic ${expectedAuth}`);
    });
  });

  describe("Supabase token storage (Issue #131)", () => {
    it("uses refresh token from Supabase when available", async () => {
      mockGetSpotifyTokens.mockResolvedValue({
        access_token: "old-access-token",
        refresh_token: "supabase-refresh-token",
        token_expires_at: new Date().toISOString(),
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
          }),
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "snap",
            tracks: { items: [], next: null },
          }),
      });

      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");
      await getAllPlaylistTracksWithSnapshot();

      // Verify Supabase token was used
      const tokenCall = mockFetch.mock.calls.find(
        (call) => typeof call[0] === "string" && call[0].includes("accounts.spotify.com/api/token")
      );
      expect(tokenCall).toBeDefined();
      const body = tokenCall![1].body as URLSearchParams;
      expect(body.get("refresh_token")).toBe("supabase-refresh-token");
    });

    it("falls back to env var when Supabase returns null", async () => {
      mockGetSpotifyTokens.mockResolvedValue(null);

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
          }),
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "snap",
            tracks: { items: [], next: null },
          }),
      });

      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");
      await getAllPlaylistTracksWithSnapshot();

      const tokenCall = mockFetch.mock.calls.find(
        (call) => typeof call[0] === "string" && call[0].includes("accounts.spotify.com/api/token")
      );
      const body = tokenCall![1].body as URLSearchParams;
      expect(body.get("refresh_token")).toBe("test-refresh-token");
    });

    it("throws when no refresh token available (Supabase null + env empty)", async () => {
      mockGetSpotifyTokens.mockResolvedValue(null);
      vi.stubEnv("SPOTIFY_REFRESH_TOKEN", "");
      vi.resetModules();

      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      await expect(getAllPlaylistTracksWithSnapshot()).rejects.toThrow(
        "No refresh token available in Supabase or SPOTIFY_REFRESH_TOKEN env var"
      );
    });

    it("falls back to env var when Supabase throws error", async () => {
      mockGetSpotifyTokens.mockRejectedValue(new Error("DB connection failed"));

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
          }),
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "snap",
            tracks: { items: [], next: null },
          }),
      });

      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");
      await getAllPlaylistTracksWithSnapshot();

      const tokenCall = mockFetch.mock.calls.find(
        (call) => typeof call[0] === "string" && call[0].includes("accounts.spotify.com/api/token")
      );
      const body = tokenCall![1].body as URLSearchParams;
      expect(body.get("refresh_token")).toBe("test-refresh-token");
    });

    it("saves tokens to Supabase after successful refresh", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
          }),
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "snap",
            tracks: { items: [], next: null },
          }),
      });

      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");
      await getAllPlaylistTracksWithSnapshot();

      expect(mockSaveSpotifyTokens).toHaveBeenCalledWith(
        expect.objectContaining({
          access_token: "new-access-token",
          refresh_token: "test-refresh-token",
        })
      );
    });

    it("saves rotated refresh token when Spotify returns one", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
            refresh_token: "rotated-refresh-token",
          }),
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "snap",
            tracks: { items: [], next: null },
          }),
      });

      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");
      await getAllPlaylistTracksWithSnapshot();

      expect(mockSaveSpotifyTokens).toHaveBeenCalledWith(
        expect.objectContaining({
          access_token: "new-access-token",
          refresh_token: "rotated-refresh-token",
        })
      );
    });

    it("continues even if Supabase save fails", async () => {
      mockSaveSpotifyTokens.mockRejectedValue(new Error("DB write failed"));

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
          }),
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "snap",
            tracks: { items: [], next: null },
          }),
      });

      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");
      const result = await getAllPlaylistTracksWithSnapshot();

      // Should still succeed despite Supabase failure
      expect(result.snapshotId).toBe("snap");
    });
  });

  describe("getCurrentlyPlaying", () => {
    it("returns track data on success", async () => {
      const { getCurrentlyPlaying } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            item: {
              id: "playing-track-123",
              name: "Test Song",
              artists: [{ name: "Test Artist" }],
              album: { name: "Test Album" },
              external_urls: { spotify: "https://open.spotify.com/track/123" },
            },
            is_playing: true,
            progress_ms: 45000,
          }),
      });

      const result = await getCurrentlyPlaying();

      expect(result).toEqual({
        track: {
          id: "playing-track-123",
          name: "Test Song",
          artists: [{ name: "Test Artist" }],
          album: { name: "Test Album" },
          external_urls: { spotify: "https://open.spotify.com/track/123" },
        },
        isPlaying: true,
        progressMs: 45000,
      });
    });

    it("returns null when nothing is playing (204)", async () => {
      const { getCurrentlyPlaying } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 204,
        json: () => Promise.resolve(null),
      });

      const result = await getCurrentlyPlaying();

      expect(result).toBeNull();
    });

    it("returns null on API error after 401 retry", async () => {
      const { getCurrentlyPlaying } = await import("./spotify");

      // First attempt: token refresh + 401
      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: () => Promise.resolve("Unauthorized"),
      });

      // Retry attempt: token refresh again + still 401
      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: () => Promise.resolve("Unauthorized"),
      });

      const result = await getCurrentlyPlaying();

      expect(result).toBeNull();
    });

    it("recovers on 401 retry success", async () => {
      const { getCurrentlyPlaying } = await import("./spotify");

      // First attempt: token refresh + 401
      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: () => Promise.resolve("Unauthorized"),
      });

      // Retry attempt: token refresh again + success
      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            item: {
              id: "retry-track",
              name: "Retry Song",
              artists: [{ name: "Test Artist" }],
              album: { name: "Test Album" },
              external_urls: { spotify: "https://open.spotify.com/track/retry" },
            },
            is_playing: true,
            progress_ms: 1000,
          }),
      });

      const result = await getCurrentlyPlaying();

      expect(result).not.toBeNull();
      expect(result?.track.id).toBe("retry-track");
    });

    it("returns null when response has no item", async () => {
      const { getCurrentlyPlaying } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            item: null,
            is_playing: false,
            progress_ms: 0,
          }),
      });

      const result = await getCurrentlyPlaying();

      expect(result).toBeNull();
    });

    it("returns null on network error", async () => {
      const { getCurrentlyPlaying } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockRejectedValueOnce(new Error("Network failure"));

      const result = await getCurrentlyPlaying();

      expect(result).toBeNull();
    });

    it("calls correct endpoint", async () => {
      const { getCurrentlyPlaying } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 204,
        json: () => Promise.resolve(null),
      });

      await getCurrentlyPlaying();

      // Verify the correct endpoint was called
      const playerCalls = mockFetch.mock.calls.filter(
        (call) => typeof call[0] === "string" && call[0].includes("me/player/currently-playing")
      );
      expect(playerCalls).toHaveLength(1);
    });
  });

  describe("getPlaylistInfo", () => {
    // Helper for parallel API calls - needs extra token mock for race condition
    const mockTokenRefreshForParallel = () => {
      // Token refresh (may be called twice due to Promise.all race)
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "test-access-token",
            expires_in: 3600,
          }),
      });
      // Extra token mock in case of race
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "test-access-token",
            expires_in: 3600,
          }),
      });
    };

    it("returns playlist name and cover image", async () => {
      vi.resetModules();
      const { getPlaylistInfo } = await import("./spotify");

      mockTokenRefreshForParallel();
      // API calls (order may vary due to Promise.all)
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ name: "My Awesome Playlist" }),
      });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve([{ url: "https://example.com/large.jpg", height: 640, width: 640 }]),
      });

      const result = await getPlaylistInfo();

      expect(result).toEqual({
        name: "My Awesome Playlist",
        cover: "https://example.com/large.jpg",
      });
    });

    it("returns null when playlist ID is missing", async () => {
      vi.stubEnv("SPOTIFY_PLAYLIST_ID", "");
      vi.resetModules();

      const { getPlaylistInfo } = await import("./spotify");

      const result = await getPlaylistInfo();

      expect(result).toBeNull();
    });

    it("returns default name when playlist has no name", async () => {
      vi.resetModules();
      const { getPlaylistInfo } = await import("./spotify");

      mockTokenRefreshForParallel();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ name: null }),
      });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve([]),
      });

      const result = await getPlaylistInfo();

      expect(result).toEqual({
        name: "Playlist",
        cover: null,
      });
    });

    it("returns null cover when no images available", async () => {
      vi.resetModules();
      const { getPlaylistInfo } = await import("./spotify");

      mockTokenRefreshForParallel();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ name: "Empty Playlist" }),
      });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve([]),
      });

      const result = await getPlaylistInfo();

      expect(result).toEqual({
        name: "Empty Playlist",
        cover: null,
      });
    });

    it("returns null on API error", async () => {
      vi.resetModules();
      const { getPlaylistInfo } = await import("./spotify");

      mockTokenRefreshForParallel();
      mockFetch.mockRejectedValueOnce(new Error("API failure"));

      const result = await getPlaylistInfo();

      expect(result).toBeNull();
    });

    it("accepts custom playlist ID", async () => {
      vi.resetModules();
      const { getPlaylistInfo } = await import("./spotify");

      mockTokenRefreshForParallel();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ name: "Custom Playlist" }),
      });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve([{ url: "https://example.com/cover.jpg" }]),
      });

      const result = await getPlaylistInfo("custom-playlist-id");

      expect(result).toEqual({
        name: "Custom Playlist",
        cover: "https://example.com/cover.jpg",
      });

      // Verify custom ID was used in API calls (info + images = 2 calls)
      const playlistCalls = mockFetch.mock.calls.filter(
        (call) => typeof call[0] === "string" && call[0].includes("custom-playlist-id")
      );
      expect(playlistCalls.length).toBe(2);
    });
  });

  describe("defensive null response checks", () => {
    // These tests cover unreachable defensive code that guards against
    // spotifyFetch returning null when response.json() returns null.
    // This is purely for TypeScript type safety since the Spotify API
    // would never return a null JSON body for these endpoints.

    it("getPlaylist throws on unexpected null response", async () => {
      const { getPlaylist } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(null),
      });

      await expect(getPlaylist()).rejects.toThrow("Unexpected null response from Spotify API");
    });

    it("getAllPlaylistTracksWithSnapshot throws on null first response", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(null),
      });

      await expect(getAllPlaylistTracksWithSnapshot()).rejects.toThrow(
        "Unexpected null response from Spotify API"
      );
    });

    it("getAllPlaylistTracksWithSnapshot throws on null pagination response", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      mockTokenRefresh();
      // First page succeeds
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "snap",
            tracks: {
              items: [{ added_at: "2025-12-10T00:00:00Z", track: { id: "t1" } }],
              next: "https://api.spotify.com/v1/playlists/test/tracks?offset=50",
            },
          }),
      });
      // Second page returns null
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(null),
      });

      await expect(getAllPlaylistTracksWithSnapshot()).rejects.toThrow(
        "Unexpected null response during pagination"
      );
    });

    it("getPlaylistSnapshotId throws on unexpected null response", async () => {
      const { getPlaylistSnapshotId } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(null),
      });

      await expect(getPlaylistSnapshotId()).rejects.toThrow(
        "Unexpected null response from Spotify API"
      );
    });

    // Tests for Issue #206: Malformed response validation
    it("getAllPlaylistTracksWithSnapshot throws when tracks object is missing", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "snap",
            // tracks object is completely missing
          }),
      });

      await expect(getAllPlaylistTracksWithSnapshot()).rejects.toThrow(
        "Spotify returned this playlist without its songs."
      );
    });

    it("getAllPlaylistTracksWithSnapshot throws when tracks.items is missing", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "snap",
            tracks: {
              // items is missing, only next present
              next: null,
            },
          }),
      });

      await expect(getAllPlaylistTracksWithSnapshot()).rejects.toThrow(
        "Spotify returned this playlist without its songs."
      );
    });

    it("getAllPlaylistTracksWithSnapshot throws when tracks.items is not an array", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "snap",
            tracks: {
              items: "not-an-array", // Invalid type
              next: null,
            },
          }),
      });

      await expect(getAllPlaylistTracksWithSnapshot()).rejects.toThrow(
        "Spotify returned this playlist without its songs."
      );
    });

    it("getAllPlaylistTracksWithSnapshot throws when pagination response items is not an array", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

      mockTokenRefresh();
      // First page succeeds
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            snapshot_id: "snap",
            tracks: {
              items: [{ added_at: "2025-12-10T00:00:00Z", track: { id: "t1" } }],
              next: "https://api.spotify.com/v1/playlists/test/tracks?offset=50",
            },
          }),
      });
      // Second page has malformed items
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            items: { corrupted: true }, // Not an array
            next: null,
          }),
      });

      await expect(getAllPlaylistTracksWithSnapshot()).rejects.toThrow(
        "Invalid Spotify pagination response: missing items array"
      );
    });
  });
});
