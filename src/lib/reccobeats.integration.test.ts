/**
 * ReccoBeats API Integration Tests
 *
 * These tests call the REAL ReccoBeats API to verify:
 * 1. API is available and responds correctly
 * 2. Graceful fallback works for tracks not in their database
 * 3. Response format is valid when track IS found
 *
 * Per CLAUDE.md: Real APIs for read-only operations (catches API format changes)
 *
 * NOTE: ReccoBeats does NOT have comprehensive Spotify track coverage.
 * It only contains tracks that have been analyzed through their service.
 * Most Spotify tracks will return 404 and gracefully fall back to defaults.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { getAudioFeatures, clearCache } from "./reccobeats";

// Known Spotify track IDs
const TRACKS = {
  // "Blinding Lights" by The Weeknd - verified to be in ReccoBeats database
  blindingLights: "0VjIjW4GlUZAMYd2vXMi3b",
  // Random ID that won't exist
  nonexistent: "zzz000000000000000000",
};

describe("ReccoBeats API Integration", () => {
  beforeEach(() => {
    clearCache();
  });

  it("fetches real audio features for Blinding Lights", async () => {
    const result = await getAudioFeatures(TRACKS.blindingLights);

    // Blinding Lights is in ReccoBeats database with known values:
    // tempo: ~171 BPM, energy: ~0.73
    expect(result.tempo).toBeGreaterThan(150);
    expect(result.tempo).toBeLessThan(200);
    expect(result.energy).toBeGreaterThan(0.5);
    expect(result.energy).toBeLessThanOrEqual(1);

    // Verify NOT defaults (would indicate API failure)
    expect(result.tempo).not.toBe(120);
    expect(result.energy).not.toBe(0.5);
  });

  it("returns defaults for nonexistent tracks", async () => {
    const result = await getAudioFeatures(TRACKS.nonexistent);

    // Should return defaults
    expect(result).toEqual({ tempo: 120, energy: 0.5 });
  });

  it("handles empty track ID without making API call", async () => {
    const start = Date.now();
    const result = await getAudioFeatures("");
    const duration = Date.now() - start;

    // Should return defaults immediately
    expect(result).toEqual({ tempo: 120, energy: 0.5 });
    // Should be instant (no network call)
    expect(duration).toBeLessThan(10);
  });

  // Note: Caching is tested in unit tests with mocks.
  // Integration tests can't reliably test caching because:
  // 1. Most tracks return 404 (not in ReccoBeats database)
  // 2. Error responses are intentionally NOT cached (track might be added later)
});
