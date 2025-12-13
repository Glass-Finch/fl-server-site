/**
 * Spotify API Client Unit Tests
 *
 * Tests for Spotify API operations with mocked fetch.
 * Critical tests for getAllPlaylistTracksWithSnapshot which handles:
 * - Fetching playlist tracks and snapshot_id
 * - Pagination handling
 * - Error handling for rate limits and auth errors
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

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
        createTrackFixture(`track${i + 1}`, `2025-12-${String(10 - Math.floor(i / 10)).padStart(2, "0")}T10:00:00Z`)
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

    it("throws on Spotify 401 auth error", async () => {
      const { getAllPlaylistTracksWithSnapshot } = await import("./spotify");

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
        (call) =>
          typeof call[0] === "string" &&
          call[0].includes("accounts.spotify.com/api/token")
      );
      expect(tokenCalls).toHaveLength(1);
    });
  });

  describe("getAudioFeatures", () => {
    it("returns audio features on success", async () => {
      const { getAudioFeatures } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            tempo: 120,
            energy: 0.8,
            danceability: 0.7,
            valence: 0.6,
            acousticness: 0.3,
            instrumentalness: 0.1,
          }),
      });

      const result = await getAudioFeatures("track123");

      expect(result).toEqual({
        tempo: 120,
        energy: 0.8,
        danceability: 0.7,
        valence: 0.6,
        acousticness: 0.3,
        instrumentalness: 0.1,
      });
    });

    it("returns null on API error", async () => {
      const { getAudioFeatures } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
        text: () => Promise.resolve("Track not found"),
      });

      const result = await getAudioFeatures("nonexistent-track");

      expect(result).toBeNull();
    });

    it("returns null on network error", async () => {
      const { getAudioFeatures } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      const result = await getAudioFeatures("track123");

      expect(result).toBeNull();
    });

    it("calls correct endpoint with track ID", async () => {
      const { getAudioFeatures } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            tempo: 100,
            energy: 0.5,
            danceability: 0.5,
            valence: 0.5,
            acousticness: 0.5,
            instrumentalness: 0.5,
          }),
      });

      await getAudioFeatures("my-track-id");

      // Verify the correct endpoint was called
      const audioCalls = mockFetch.mock.calls.filter(
        (call) =>
          typeof call[0] === "string" &&
          call[0].includes("audio-features/my-track-id")
      );
      expect(audioCalls).toHaveLength(1);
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

    it("returns null on API error", async () => {
      const { getCurrentlyPlaying } = await import("./spotify");

      mockTokenRefresh();
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
      });

      const result = await getCurrentlyPlaying();

      expect(result).toBeNull();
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
        (call) =>
          typeof call[0] === "string" &&
          call[0].includes("me/player/currently-playing")
      );
      expect(playerCalls).toHaveLength(1);
    });
  });
});
