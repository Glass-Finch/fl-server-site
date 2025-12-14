/**
 * ReccoBeats API Client Unit Tests
 *
 * Tests for ReccoBeats audio features API with mocked fetch.
 * Per CLAUDE.md: Tests must verify SPECIFIC behavior, no automatic passing.
 *
 * API Flow:
 * 1. GET /v1/track?ids=<spotify_id> → returns track with ReccoBeats internal ID
 * 2. GET /v1/track/<internal_id>/audio-features → returns audio features
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { getAudioFeatures, clearCache, clearFeaturesCache } from "./reccobeats";

// Mock global fetch
const mockFetch = vi.fn();
global.fetch = mockFetch;

// Helper to create mock responses for the two-step flow
const mockTrackLookup = (reccoId: string) => ({
  ok: true,
  json: () =>
    Promise.resolve({
      content: [{ id: reccoId, trackTitle: "Test Track", href: "https://spotify.com/track/test" }],
    }),
});

const mockAudioFeatures = (tempo: number, energy: number) => ({
  ok: true,
  json: () => Promise.resolve({ tempo, energy }),
});

const mockError = (status: number) => ({
  ok: false,
  status,
});

describe("reccobeats", () => {
  beforeEach(() => {
    mockFetch.mockReset();
    clearCache();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("getAudioFeatures", () => {
    it("returns audio features on successful API response", async () => {
      // Mock both API calls
      mockFetch
        .mockResolvedValueOnce(mockTrackLookup("recco-uuid-123"))
        .mockResolvedValueOnce(mockAudioFeatures(147.78, 0.69));

      const result = await getAudioFeatures("test-track-id");

      expect(result).toEqual({ tempo: 147.78, energy: 0.69 });
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it("returns defaults on 404 (track not found in lookup)", async () => {
      mockFetch.mockResolvedValueOnce(mockError(404));

      const result = await getAudioFeatures("nonexistent-track");

      expect(result).toEqual({ tempo: 120, energy: 0.5 });
      expect(mockFetch).toHaveBeenCalledTimes(1); // Only lookup call
    });

    it("returns defaults when track lookup returns empty content", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ content: [] }),
      });

      const result = await getAudioFeatures("not-in-database");

      expect(result).toEqual({ tempo: 120, energy: 0.5 });
    });

    it("returns defaults on 500 (server error)", async () => {
      mockFetch.mockResolvedValueOnce(mockError(500));

      const result = await getAudioFeatures("test-track-id");

      expect(result).toEqual({ tempo: 120, energy: 0.5 });
    });

    it("returns defaults on network error", async () => {
      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      const result = await getAudioFeatures("test-track-id");

      expect(result).toEqual({ tempo: 120, energy: 0.5 });
    });

    it("returns defaults when trackId is empty", async () => {
      const result = await getAudioFeatures("");

      expect(result).toEqual({ tempo: 120, energy: 0.5 });
      // Should not make any fetch call
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("constructs correct URLs for both API calls", async () => {
      mockFetch
        .mockResolvedValueOnce(mockTrackLookup("uuid-456"))
        .mockResolvedValueOnce(mockAudioFeatures(120, 0.5));

      await getAudioFeatures("abc123");

      // First call: lookup by Spotify ID
      expect(mockFetch).toHaveBeenNthCalledWith(
        1,
        "https://api.reccobeats.com/v1/track?ids=abc123",
        expect.objectContaining({
          headers: { Accept: "application/json" },
        })
      );

      // Second call: audio features by ReccoBeats ID
      expect(mockFetch).toHaveBeenNthCalledWith(
        2,
        "https://api.reccobeats.com/v1/track/uuid-456/audio-features",
        expect.objectContaining({
          headers: { Accept: "application/json" },
        })
      );
    });

    it("handles malformed JSON response gracefully", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.reject(new Error("Invalid JSON")),
      });

      const result = await getAudioFeatures("test-track-id");

      expect(result).toEqual({ tempo: 120, energy: 0.5 });
    });

    it("handles response with missing tempo field", async () => {
      mockFetch
        .mockResolvedValueOnce(mockTrackLookup("uuid-789"))
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({ energy: 0.8 }), // tempo is missing
        });

      const result = await getAudioFeatures("test-track-id");

      expect(result).toEqual({ tempo: 120, energy: 0.8 });
    });

    it("handles response with missing energy field", async () => {
      mockFetch
        .mockResolvedValueOnce(mockTrackLookup("uuid-101"))
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({ tempo: 140 }), // energy is missing
        });

      const result = await getAudioFeatures("test-track-id");

      expect(result).toEqual({ tempo: 140, energy: 0.5 });
    });

    it("passes AbortSignal to both fetch calls when provided", async () => {
      mockFetch
        .mockResolvedValueOnce(mockTrackLookup("uuid-signal"))
        .mockResolvedValueOnce(mockAudioFeatures(120, 0.5));

      const controller = new AbortController();
      await getAudioFeatures("test-track-id", controller.signal);

      expect(mockFetch).toHaveBeenNthCalledWith(
        1,
        expect.any(String),
        expect.objectContaining({ signal: controller.signal })
      );
      expect(mockFetch).toHaveBeenNthCalledWith(
        2,
        expect.any(String),
        expect.objectContaining({ signal: controller.signal })
      );
    });

    it("returns defaults when fetch is aborted", async () => {
      const abortError = new Error("Aborted");
      abortError.name = "AbortError";
      mockFetch.mockRejectedValueOnce(abortError);

      const result = await getAudioFeatures("test-track-id");

      expect(result).toEqual({ tempo: 120, energy: 0.5 });
    });

    it("returns defaults when audio-features call fails after successful lookup", async () => {
      mockFetch
        .mockResolvedValueOnce(mockTrackLookup("uuid-fail"))
        .mockResolvedValueOnce(mockError(500));

      const result = await getAudioFeatures("test-track-id");

      expect(result).toEqual({ tempo: 120, energy: 0.5 });
    });
  });

  describe("caching", () => {
    it("caches results and returns cached value on repeat call", async () => {
      // First call - fetches from API (2 calls)
      mockFetch
        .mockResolvedValueOnce(mockTrackLookup("cached-uuid"))
        .mockResolvedValueOnce(mockAudioFeatures(140, 0.7));

      const result1 = await getAudioFeatures("cached-track");
      expect(result1).toEqual({ tempo: 140, energy: 0.7 });
      expect(mockFetch).toHaveBeenCalledTimes(2);

      // Second call - should use cache, no new API calls
      const result2 = await getAudioFeatures("cached-track");
      expect(result2).toEqual({ tempo: 140, energy: 0.7 });
      expect(mockFetch).toHaveBeenCalledTimes(2); // Still 2, no new fetches
    });

    it("caches ID lookup separately from audio features", async () => {
      // First track
      mockFetch
        .mockResolvedValueOnce(mockTrackLookup("uuid-a"))
        .mockResolvedValueOnce(mockAudioFeatures(120, 0.5));

      await getAudioFeatures("track-a");
      expect(mockFetch).toHaveBeenCalledTimes(2);

      // Clear only feature cache by getting a new track that fails on features
      // The ID should still be cached
      clearCache();

      // After clearCache, both caches are cleared
      mockFetch
        .mockResolvedValueOnce(mockTrackLookup("uuid-a"))
        .mockResolvedValueOnce(mockAudioFeatures(120, 0.5));

      await getAudioFeatures("track-a");
      expect(mockFetch).toHaveBeenCalledTimes(4); // Both calls made again
    });

    it("fetches different tracks separately", async () => {
      mockFetch
        .mockResolvedValueOnce(mockTrackLookup("uuid-x"))
        .mockResolvedValueOnce(mockAudioFeatures(120, 0.5))
        .mockResolvedValueOnce(mockTrackLookup("uuid-y"))
        .mockResolvedValueOnce(mockAudioFeatures(180, 0.9));

      const result1 = await getAudioFeatures("track-a");
      const result2 = await getAudioFeatures("track-b");

      expect(result1).toEqual({ tempo: 120, energy: 0.5 });
      expect(result2).toEqual({ tempo: 180, energy: 0.9 });
      expect(mockFetch).toHaveBeenCalledTimes(4); // 2 calls per track
    });

    it("uses ID cache when features cache is cleared but ID was previously looked up", async () => {
      // This test verifies the ID cache works independently from features cache
      // First call populates both caches, then we clear only features cache

      // First call - both lookups succeed
      mockFetch
        .mockResolvedValueOnce(mockTrackLookup("uuid-id-cached"))
        .mockResolvedValueOnce(mockAudioFeatures(140, 0.7));

      const result1 = await getAudioFeatures("track-id-test");
      expect(result1).toEqual({ tempo: 140, energy: 0.7 });
      expect(mockFetch).toHaveBeenCalledTimes(2);

      // Clear only features cache (ID cache remains)
      clearFeaturesCache();

      // Second call - features cache MISS, but ID cache HIT
      // Should only need to fetch audio features (not track lookup)
      mockFetch.mockResolvedValueOnce(mockAudioFeatures(150, 0.8));

      const result2 = await getAudioFeatures("track-id-test");
      expect(result2).toEqual({ tempo: 150, energy: 0.8 });
      // Only 1 new fetch (audio features), not 2 (no track lookup needed)
      expect(mockFetch).toHaveBeenCalledTimes(3);
    });
  });
});
