/**
 * LRCLIB API Integration Tests
 *
 * These tests call the REAL LRCLIB API to verify:
 * 1. API is available and responds correctly
 * 2. Response format matches expected structure
 * 3. Synced lyrics parsing works with real data
 *
 * Per CLAUDE.md: Real APIs for read-only operations (catches API format changes)
 *
 * LRCLIB is a free, community-maintained lyrics database.
 * https://lrclib.net
 */

import { describe, it, expect } from "vitest";
import { getLyrics, searchLyrics, parseSyncedLyrics } from "./lrclib";

// Well-known tracks that should always have lyrics
const TRACKS = {
  // "Bohemian Rhapsody" by Queen - classic with synced lyrics
  bohemianRhapsody: { track: "Bohemian Rhapsody", artist: "Queen" },
  // "Never Gonna Give You Up" by Rick Astley - well-known
  rickRoll: { track: "Never Gonna Give You Up", artist: "Rick Astley" },
  // Nonexistent track
  nonexistent: { track: "xyznonexistent123456", artist: "NoSuchArtist999" },
};

describe("LRCLIB API Integration", () => {
  it("fetches lyrics for Bohemian Rhapsody", async () => {
    const result = await getLyrics(TRACKS.bohemianRhapsody.track, TRACKS.bohemianRhapsody.artist);

    // Should return lyrics with correct metadata
    expect(result).not.toBeNull();
    expect(result!.trackName.toLowerCase()).toContain("bohemian");
    expect(result!.artistName.toLowerCase()).toContain("queen");

    // Should have plain lyrics with recognizable content
    expect(typeof result!.lyrics).toBe("string");
    expect(result!.lyrics!.length).toBeGreaterThan(100);
    expect(result!.lyrics!.toLowerCase()).toContain("mama");

    // Verify response structure
    expect(result).toHaveProperty("trackName");
    expect(result).toHaveProperty("artistName");
    expect(result).toHaveProperty("albumName");
    expect(result).toHaveProperty("duration");
    expect(result).toHaveProperty("lyrics");
    expect(result).toHaveProperty("syncedLyrics");
    expect(result).toHaveProperty("instrumental");
  });

  it("fetches synced lyrics and parses correctly", async () => {
    const result = await getLyrics(TRACKS.bohemianRhapsody.track, TRACKS.bohemianRhapsody.artist);

    // Should have synced lyrics (LRC format)
    if (result?.syncedLyrics) {
      const parsed = parseSyncedLyrics(result.syncedLyrics);

      // Should parse into timed lines
      expect(parsed.length).toBeGreaterThan(0);

      // Each line should have time and text
      for (const line of parsed) {
        expect(typeof line.time).toBe("number");
        expect(line.time).toBeGreaterThanOrEqual(0);
        expect(typeof line.text).toBe("string");
      }

      // Should be sorted by time
      for (let i = 1; i < parsed.length; i++) {
        expect(parsed[i].time).toBeGreaterThanOrEqual(parsed[i - 1].time);
      }
    }
  });

  // Retry: LRCLIB API occasionally returns empty results due to server instability
  it("searches for lyrics by track name", { retry: 2 }, async () => {
    const result = await searchLyrics(TRACKS.rickRoll.track, TRACKS.rickRoll.artist);

    // Should find the song
    expect(result).not.toBeNull();
    expect(result!.artistName?.toLowerCase()).toContain("rick");

    // Should have the famous lyrics
    expect(result!.lyrics?.toLowerCase()).toContain("never gonna give you up");
  });

  it("returns null for nonexistent tracks", async () => {
    const result = await getLyrics(TRACKS.nonexistent.track, TRACKS.nonexistent.artist);

    // Should gracefully return null
    expect(result).toBeNull();
  });

  it("returns null for empty search", async () => {
    const result = await searchLyrics("");

    // Should gracefully return null
    expect(result).toBeNull();
  });

  // Note: We don't test rate limiting because LRCLIB is generous
  // and we don't want to abuse their free service
});
