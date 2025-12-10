/**
 * Lyrics API Route Tests
 *
 * Tests for the /api/lyrics endpoint.
 * Mocks the genius.ts module to avoid real API calls.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createTestRequest } from "@/test/helpers";

// Mock the genius module
vi.mock("@/lib/genius", () => ({
  getLyrics: vi.fn(),
}));

describe("/api/lyrics", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("GET", () => {
    it("returns 400 when title parameter is missing", async () => {
      const { GET } = await import("./route");
      const request = createTestRequest("http://localhost/api/lyrics");

      const response = await GET(request);

      expect(response.status).toBe(400);
      const body = await response.json();
      expect(body.error).toContain("title");
    });

    it("returns lyrics when song is found", async () => {
      const geniusModule = await import("@/lib/genius");
      const mockGetLyrics = vi.mocked(geniusModule.getLyrics);

      mockGetLyrics.mockResolvedValueOnce({
        song: {
          id: 12345,
          title: "Test Song",
          artist: "Test Artist",
          artistImageUrl: "https://example.com/artist.jpg",
          url: "https://genius.com/test-lyrics",
          albumName: "Test Album",
          albumArtUrl: "https://example.com/album.jpg",
          releaseDate: "2025",
          songArtUrl: "https://example.com/art.jpg",
          description: "A test song",
        },
        lyrics: "These are the test lyrics\nLine two",
        lyricsUrl: "https://genius.com/test-lyrics",
      });

      const { GET } = await import("./route");
      const request = createTestRequest(
        "http://localhost/api/lyrics?title=Test+Song"
      );

      const response = await GET(request);

      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.song.title).toBe("Test Song");
      expect(body.lyrics).toContain("test lyrics");
      expect(body.lyricsUrl).toBe("https://genius.com/test-lyrics");
    });

    it("includes artist in search when provided", async () => {
      const geniusModule = await import("@/lib/genius");
      const mockGetLyrics = vi.mocked(geniusModule.getLyrics);

      mockGetLyrics.mockResolvedValueOnce({
        song: {
          id: 12345,
          title: "Test Song",
          artist: "Test Artist",
          artistImageUrl: "https://example.com/artist.jpg",
          url: "https://genius.com/test-lyrics",
          albumName: null,
          albumArtUrl: null,
          releaseDate: null,
          songArtUrl: "https://example.com/art.jpg",
          description: null,
        },
        lyrics: "Lyrics here",
        lyricsUrl: "https://genius.com/test-lyrics",
      });

      const { GET } = await import("./route");
      const request = createTestRequest(
        "http://localhost/api/lyrics?title=Test+Song&artist=Test+Artist"
      );

      await GET(request);

      expect(mockGetLyrics).toHaveBeenCalledWith("Test Song", "Test Artist");
    });

    it("returns 404 when song not found", async () => {
      const geniusModule = await import("@/lib/genius");
      const mockGetLyrics = vi.mocked(geniusModule.getLyrics);

      mockGetLyrics.mockResolvedValueOnce(null);

      const { GET } = await import("./route");
      const request = createTestRequest(
        "http://localhost/api/lyrics?title=Nonexistent+Song"
      );

      const response = await GET(request);

      expect(response.status).toBe(404);
      const body = await response.json();
      expect(body.error).toContain("not found");
    });

    it("returns 500 on internal error", async () => {
      const geniusModule = await import("@/lib/genius");
      const mockGetLyrics = vi.mocked(geniusModule.getLyrics);

      mockGetLyrics.mockRejectedValueOnce(new Error("API error"));

      const { GET } = await import("./route");
      const request = createTestRequest(
        "http://localhost/api/lyrics?title=Test+Song"
      );

      const response = await GET(request);

      expect(response.status).toBe(500);
      const body = await response.json();
      expect(body.error).toBeDefined();
    });

    it("includes correct cache headers", async () => {
      const geniusModule = await import("@/lib/genius");
      const mockGetLyrics = vi.mocked(geniusModule.getLyrics);

      mockGetLyrics.mockResolvedValueOnce({
        song: {
          id: 12345,
          title: "Test Song",
          artist: "Test Artist",
          artistImageUrl: "https://example.com/artist.jpg",
          url: "https://genius.com/test-lyrics",
          albumName: null,
          albumArtUrl: null,
          releaseDate: null,
          songArtUrl: "https://example.com/art.jpg",
          description: null,
        },
        lyrics: "Lyrics",
        lyricsUrl: "https://genius.com/test-lyrics",
      });

      const { GET } = await import("./route");
      const request = createTestRequest(
        "http://localhost/api/lyrics?title=Test+Song"
      );

      const response = await GET(request);

      const cacheControl = response.headers.get("Cache-Control");
      expect(cacheControl).toContain("s-maxage=3600");
      expect(cacheControl).toContain("stale-while-revalidate");
    });

    it("has correct cache duration of 1 hour", async () => {
      const geniusModule = await import("@/lib/genius");
      const mockGetLyrics = vi.mocked(geniusModule.getLyrics);

      mockGetLyrics.mockResolvedValueOnce({
        song: {
          id: 12345,
          title: "Test Song",
          artist: "Test Artist",
          artistImageUrl: "https://example.com/artist.jpg",
          url: "https://genius.com/test-lyrics",
          albumName: null,
          albumArtUrl: null,
          releaseDate: null,
          songArtUrl: "https://example.com/art.jpg",
          description: null,
        },
        lyrics: "Lyrics",
        lyricsUrl: "https://genius.com/test-lyrics",
      });

      const { GET } = await import("./route");
      const request = createTestRequest(
        "http://localhost/api/lyrics?title=Test+Song"
      );

      const response = await GET(request);

      const cacheControl = response.headers.get("Cache-Control");
      // 3600 seconds = 1 hour
      expect(cacheControl).toContain("3600");
    });
  });
});
