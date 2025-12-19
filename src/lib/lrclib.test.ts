/**
 * LRCLIB API client tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { searchLyrics, getLyrics, parseSyncedLyrics } from "./lrclib";

const mockFetch = vi.fn();
global.fetch = mockFetch;

describe("lrclib", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("searchLyrics", () => {
    const mockResult = {
      id: 1,
      name: "Test Song",
      trackName: "Test Song",
      artistName: "Test Artist",
      albumName: "Test Album",
      duration: 180,
      instrumental: false,
      plainLyrics: "Hello world\nThis is a test",
      syncedLyrics: "[00:00.00] Hello world\n[00:05.00] This is a test",
    };

    it("searches with track name only", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve([mockResult]),
      });

      const result = await searchLyrics("Test Song");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("track_name=Test+Song"),
        expect.objectContaining({
          headers: expect.objectContaining({
            "User-Agent": "fl-server-site/1.0 (https://fl-server-site.vercel.app)",
          }),
        })
      );
      expect(result).toEqual({
        trackName: "Test Song",
        artistName: "Test Artist",
        albumName: "Test Album",
        duration: 180,
        lyrics: "Hello world\nThis is a test",
        syncedLyrics: "[00:00.00] Hello world\n[00:05.00] This is a test",
        instrumental: false,
      });
    });

    it("searches with track name and artist", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve([mockResult]),
      });

      await searchLyrics("Test Song", "Test Artist");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("artist_name=Test+Artist"),
        expect.any(Object)
      );
    });

    // Consolidated null-return tests using it.each() for DRY
    it.each([
      {
        scenario: "non-200 response",
        setup: () => mockFetch.mockResolvedValue({ ok: false, status: 500 }),
      },
      {
        scenario: "empty results",
        setup: () => mockFetch.mockResolvedValue({ ok: true, json: () => Promise.resolve([]) }),
      },
      {
        scenario: "null results",
        setup: () => mockFetch.mockResolvedValue({ ok: true, json: () => Promise.resolve(null) }),
      },
      {
        scenario: "fetch error",
        setup: () => mockFetch.mockRejectedValue(new Error("Network error")),
      },
    ])("returns null on $scenario", async ({ setup }) => {
      setup();
      const result = await searchLyrics("Test Song");
      expect(result).toBeNull();
    });

    it("prefers results with plain lyrics", async () => {
      const noLyrics = { ...mockResult, id: 2, plainLyrics: null };
      const withLyrics = { ...mockResult, id: 1 };

      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve([noLyrics, withLyrics]),
      });

      const result = await searchLyrics("Test Song");
      expect(result?.lyrics).toBe("Hello world\nThis is a test");
    });

    it("prefers results with synced lyrics", async () => {
      const noSynced = { ...mockResult, id: 2, syncedLyrics: null };
      const withSynced = { ...mockResult, id: 1 };

      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve([noSynced, withSynced]),
      });

      const result = await searchLyrics("Test Song");
      expect(result?.syncedLyrics).toBe("[00:00.00] Hello world\n[00:05.00] This is a test");
    });

    it("prefers exact artist match", async () => {
      const wrongArtist = { ...mockResult, id: 2, artistName: "Other Artist" };
      const exactArtist = { ...mockResult, id: 1, artistName: "Test Artist" };

      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve([wrongArtist, exactArtist]),
      });

      const result = await searchLyrics("Test Song", "Test Artist");
      expect(result?.artistName).toBe("Test Artist");
    });

    it("handles case-insensitive artist matching", async () => {
      const wrongArtist = { ...mockResult, id: 2, artistName: "Other Artist" };
      const exactArtist = { ...mockResult, id: 1, artistName: "TEST ARTIST" };

      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve([wrongArtist, exactArtist]),
      });

      const result = await searchLyrics("Test Song", "test artist");
      expect(result?.artistName).toBe("TEST ARTIST");
    });
  });

  describe("getLyrics", () => {
    const mockResult = {
      id: 1,
      name: "Test Song",
      trackName: "Test Song",
      artistName: "Test Artist",
      albumName: "Test Album",
      duration: 180,
      instrumental: false,
      plainLyrics: "Hello world",
      syncedLyrics: "[00:00.00] Hello world",
    };

    it("gets lyrics with required params", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockResult),
      });

      const result = await getLyrics("Test Song", "Test Artist");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("track_name=Test+Song"),
        expect.objectContaining({
          headers: expect.objectContaining({
            "User-Agent": "fl-server-site/1.0 (https://fl-server-site.vercel.app)",
          }),
        })
      );
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("artist_name=Test+Artist"),
        expect.objectContaining({
          headers: expect.objectContaining({
            "User-Agent": "fl-server-site/1.0 (https://fl-server-site.vercel.app)",
          }),
        })
      );
      expect(result).toEqual({
        trackName: "Test Song",
        artistName: "Test Artist",
        albumName: "Test Album",
        duration: 180,
        lyrics: "Hello world",
        syncedLyrics: "[00:00.00] Hello world",
        instrumental: false,
      });
    });

    it("includes album name when provided", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockResult),
      });

      await getLyrics("Test Song", "Test Artist", "Test Album");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("album_name=Test+Album"),
        expect.any(Object)
      );
    });

    it("includes duration when provided", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockResult),
      });

      await getLyrics("Test Song", "Test Artist", undefined, 180.5);

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("duration=181"),
        expect.any(Object)
      );
    });

    it("falls back to search on 404", async () => {
      const searchResult = { ...mockResult, trackName: "Found via search" };

      mockFetch
        .mockResolvedValueOnce({ ok: false, status: 404 })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve([searchResult]),
        });

      const result = await getLyrics("Test Song", "Test Artist");

      expect(result?.trackName).toBe("Found via search");
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    // Consolidated null-return tests using it.each() for DRY
    it.each([
      {
        scenario: "non-404 error",
        setup: () => mockFetch.mockResolvedValue({ ok: false, status: 500 }),
      },
      {
        scenario: "fetch error",
        setup: () => mockFetch.mockRejectedValue(new Error("Network error")),
      },
    ])("returns null on $scenario", async ({ setup }) => {
      setup();
      const result = await getLyrics("Test Song", "Test Artist");
      expect(result).toBeNull();
    });
  });

  describe("parseSyncedLyrics", () => {
    it("parses LRC format correctly", () => {
      const lrc = "[00:00.00] First line\n[00:05.50] Second line\n[01:30.25] Third line";
      const result = parseSyncedLyrics(lrc);

      expect(result).toEqual([
        { time: 0, text: "First line" },
        { time: 5500, text: "Second line" },
        { time: 90250, text: "Third line" },
      ]);
    });

    it("sorts lines by time", () => {
      const lrc = "[00:10.00] Second\n[00:00.00] First\n[00:20.00] Third";
      const result = parseSyncedLyrics(lrc);

      expect(result[0].text).toBe("First");
      expect(result[1].text).toBe("Second");
      expect(result[2].text).toBe("Third");
    });

    it("handles empty input", () => {
      const result = parseSyncedLyrics("");
      expect(result).toEqual([]);
    });

    it("trims whitespace from text", () => {
      const lrc = "[00:00.00]   Hello world   ";
      const result = parseSyncedLyrics(lrc);

      expect(result[0].text).toBe("Hello world");
    });

    it("ignores malformed lines", () => {
      const lrc = "[00:00.00] Good line\nBad line without timestamp\n[00:05.00] Another good line";
      const result = parseSyncedLyrics(lrc);

      expect(result).toHaveLength(2);
    });

    // Issue #156 edge cases
    it("handles LRC with only brackets (no centiseconds)", () => {
      // Some LRC files use [00:00] format instead of [00:00.00]
      const lrc = "[00:00] Hello\n[00:05] World";
      const result = parseSyncedLyrics(lrc);

      // Current regex requires centiseconds, so these should be ignored
      expect(result).toEqual([]);
    });

    it("handles metadata tags in LRC", () => {
      // LRC files often have metadata like [ar:Artist], [ti:Title]
      const lrc = "[ar:Test Artist]\n[ti:Test Song]\n[00:00.00] First line\n[00:05.00] Second line";
      const result = parseSyncedLyrics(lrc);

      // Should only parse timestamped lines, not metadata
      expect(result).toHaveLength(2);
      expect(result[0].text).toBe("First line");
    });

    it("handles timestamp at end of string with no text", () => {
      const lrc = "[00:00.00] First line\n[00:10.00]";
      const result = parseSyncedLyrics(lrc);

      expect(result).toHaveLength(2);
      expect(result[0].text).toBe("First line");
      expect(result[1].text).toBe(""); // Empty text after final timestamp
    });
  });

  // Issue #156 edge cases
  describe("edge cases", () => {
    it("handles malformed JSON response in searchLyrics", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.reject(new SyntaxError("Unexpected token")),
      });

      const result = await searchLyrics("Test Song");
      expect(result).toBeNull();
    });

    it("handles malformed JSON response in getLyrics", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.reject(new SyntaxError("Unexpected token")),
      });

      const result = await getLyrics("Test Song", "Test Artist");
      expect(result).toBeNull();
    });

    it("handles response with missing optional fields", async () => {
      const minimalResult = {
        id: 1,
        name: "Test",
        trackName: "Test Song",
        artistName: "Test Artist",
        albumName: null,
        duration: 180,
        instrumental: false,
        plainLyrics: null,
        syncedLyrics: null,
      };

      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(minimalResult),
      });

      const result = await getLyrics("Test Song", "Test Artist");

      expect(result).toEqual({
        trackName: "Test Song",
        artistName: "Test Artist",
        albumName: null,
        duration: 180,
        lyrics: null,
        syncedLyrics: null,
        instrumental: false,
      });
    });

    it("handles instrumental track correctly", async () => {
      const instrumentalResult = {
        id: 1,
        name: "Instrumental Track",
        trackName: "Epic Instrumental",
        artistName: "Orchestra",
        albumName: "Soundtrack",
        duration: 240,
        instrumental: true,
        plainLyrics: null,
        syncedLyrics: null,
      };

      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve([instrumentalResult]),
      });

      const result = await searchLyrics("Epic Instrumental");

      expect(result?.instrumental).toBe(true);
      expect(result?.lyrics).toBeNull();
    });
  });
});
