/**
 * Genius API Unit Tests
 *
 * All HTTP requests are mocked via global.fetch.
 * These tests focus on:
 * - Search response parsing
 * - Song details parsing
 * - Lyrics scraping from HTML
 * - Error handling
 * - HTML entity decoding
 */

import { describe, it, expect, vi, beforeEach, afterEach, Mock } from "vitest";
import { createMockResponse } from "@/test/helpers";

// Store original fetch
const originalFetch = global.fetch;

describe("genius", () => {
  let mockFetch: Mock;

  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("GENIUS_ACCESS_TOKEN", "test-genius-token");

    // Reset modules to clear any cached state
    vi.resetModules();

    // Mock fetch
    mockFetch = vi.fn();
    global.fetch = mockFetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe("searchSong", () => {
    it("returns song when search finds a match", async () => {
      const { searchSong } = await import("./genius");

      mockFetch.mockResolvedValueOnce(
        createMockResponse({
          response: {
            hits: [
              {
                result: {
                  id: 12345,
                  title: "Test Song",
                  title_with_featured: "Test Song (feat. Artist)",
                  url: "https://genius.com/Artist-test-song-lyrics",
                  path: "/Artist-test-song-lyrics",
                  primary_artist: {
                    id: 1,
                    name: "Test Artist",
                    image_url: "https://example.com/artist.jpg",
                  },
                  song_art_image_url: "https://example.com/art.jpg",
                  song_art_image_thumbnail_url: "https://example.com/art_thumb.jpg",
                },
              },
            ],
          },
        })
      );

      const result = await searchSong("Test Song", "Test Artist");

      expect(result).not.toBeNull();
      expect(result?.id).toBe(12345);
      expect(result?.title).toBe("Test Song");
      expect(result?.artist).toBe("Test Artist");
      expect(result?.url).toBe("https://genius.com/Artist-test-song-lyrics");

      // Verify fetch was called with correct auth header
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("api.genius.com/search"),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: "Bearer test-genius-token",
          }),
        })
      );
    });

    it("returns null when no results found", async () => {
      const { searchSong } = await import("./genius");

      mockFetch.mockResolvedValueOnce(
        createMockResponse({
          response: {
            hits: [],
          },
        })
      );

      const result = await searchSong("Nonexistent Song");

      expect(result).toBeNull();
    });

    it("handles API errors gracefully", async () => {
      const { searchSong } = await import("./genius");

      mockFetch.mockResolvedValueOnce(
        createMockResponse({ error: "Unauthorized" }, false, 401)
      );

      const result = await searchSong("Test Song");

      expect(result).toBeNull();
    });

    it("handles unexpected API response structure", async () => {
      const { searchSong } = await import("./genius");

      mockFetch.mockResolvedValueOnce(
        createMockResponse({
          unexpected: "format",
        })
      );

      const result = await searchSong("Test Song");

      // Should return null instead of throwing or returning undefined
      expect(result).toBeNull();
    });

    it("handles network errors gracefully", async () => {
      const { searchSong } = await import("./genius");

      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      const result = await searchSong("Test Song");

      expect(result).toBeNull();
    });
  });

  describe("getSongById", () => {
    it("returns detailed song info", async () => {
      const { getSongById } = await import("./genius");

      mockFetch.mockResolvedValueOnce(
        createMockResponse({
          response: {
            song: {
              id: 12345,
              title: "Test Song",
              title_with_featured: "Test Song",
              url: "https://genius.com/Artist-test-song-lyrics",
              path: "/Artist-test-song-lyrics",
              description: {
                plain: "A great song about testing.",
              },
              primary_artist: {
                id: 1,
                name: "Test Artist",
                image_url: "https://example.com/artist.jpg",
              },
              album: {
                id: 100,
                name: "Test Album",
                cover_art_url: "https://example.com/album.jpg",
              },
              release_date_for_display: "January 1, 2025",
              song_art_image_url: "https://example.com/art.jpg",
            },
          },
        })
      );

      const result = await getSongById(12345);

      expect(result).not.toBeNull();
      expect(result?.id).toBe(12345);
      expect(result?.albumName).toBe("Test Album");
      expect(result?.albumArtUrl).toBe("https://example.com/album.jpg");
      expect(result?.releaseDate).toBe("January 1, 2025");
      expect(result?.description).toBe("A great song about testing.");
    });

    it("handles missing album info", async () => {
      const { getSongById } = await import("./genius");

      mockFetch.mockResolvedValueOnce(
        createMockResponse({
          response: {
            song: {
              id: 12345,
              title: "Test Song",
              title_with_featured: "Test Song",
              url: "https://genius.com/Artist-test-song-lyrics",
              path: "/Artist-test-song-lyrics",
              description: {},
              primary_artist: {
                id: 1,
                name: "Test Artist",
                image_url: "https://example.com/artist.jpg",
              },
              // No album field
              release_date_for_display: null,
              song_art_image_url: "https://example.com/art.jpg",
            },
          },
        })
      );

      const result = await getSongById(12345);

      expect(result).not.toBeNull();
      expect(result?.albumName).toBeNull();
      expect(result?.albumArtUrl).toBeNull();
    });

    it("returns null on API error", async () => {
      const { getSongById } = await import("./genius");

      mockFetch.mockResolvedValueOnce(
        createMockResponse({ error: "Not found" }, false, 404)
      );

      const result = await getSongById(99999);

      expect(result).toBeNull();
    });
  });

  describe("scrapeLyrics", () => {
    it("extracts lyrics from data-lyrics-container divs", async () => {
      const { scrapeLyrics } = await import("./genius");

      const mockHtml = `
        <!DOCTYPE html>
        <html>
        <body>
          <div data-lyrics-container="true">
            First verse line one<br/>
            First verse line two
          </div>
          <div data-lyrics-container="true">
            Second verse line one<br/>
            Second verse line two
          </div>
        </body>
        </html>
      `;

      mockFetch.mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(mockHtml),
      } as Response);

      const result = await scrapeLyrics("https://genius.com/test-lyrics");

      expect(result).not.toBeNull();
      expect(result).toContain("First verse line one");
      expect(result).toContain("Second verse line one");
    });

    it("extracts lyrics from Lyrics__Container class (fallback)", async () => {
      const { scrapeLyrics } = await import("./genius");

      const mockHtml = `
        <!DOCTYPE html>
        <html>
        <body>
          <div class="Lyrics__Container-xyz123">
            Verse one line one<br/>
            Verse one line two
          </div>
        </body>
        </html>
      `;

      mockFetch.mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(mockHtml),
      } as Response);

      const result = await scrapeLyrics("https://genius.com/test-lyrics");

      expect(result).not.toBeNull();
      expect(result).toContain("Verse one line one");
    });

    it("returns null when no lyrics found on page", async () => {
      const { scrapeLyrics } = await import("./genius");

      const mockHtml = `
        <!DOCTYPE html>
        <html>
        <body>
          <div>No lyrics here</div>
        </body>
        </html>
      `;

      mockFetch.mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(mockHtml),
      } as Response);

      const result = await scrapeLyrics("https://genius.com/test-lyrics");

      expect(result).toBeNull();
    });

    it("returns null on HTTP error", async () => {
      const { scrapeLyrics } = await import("./genius");

      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
      } as Response);

      const result = await scrapeLyrics("https://genius.com/nonexistent");

      expect(result).toBeNull();
    });

    it("handles network errors gracefully", async () => {
      const { scrapeLyrics } = await import("./genius");

      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      const result = await scrapeLyrics("https://genius.com/test-lyrics");

      expect(result).toBeNull();
    });

    it("decodes HTML entities correctly", async () => {
      const { scrapeLyrics } = await import("./genius");

      const mockHtml = `
        <!DOCTYPE html>
        <html>
        <body>
          <div data-lyrics-container="true">
            Rock &amp; Roll<br/>
            It&#x27;s a test &quot;with quotes&quot;<br/>
            Less &lt;than&gt; more
          </div>
        </body>
        </html>
      `;

      mockFetch.mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(mockHtml),
      } as Response);

      const result = await scrapeLyrics("https://genius.com/test-lyrics");

      expect(result).not.toBeNull();
      expect(result).toContain("Rock & Roll");
      expect(result).toContain("It's a test");
      expect(result).toContain('"with quotes"');
      expect(result).toContain("Less <than> more");
    });

    it("removes HTML links but preserves link text", async () => {
      const { scrapeLyrics } = await import("./genius");

      const mockHtml = `
        <!DOCTYPE html>
        <html>
        <body>
          <div data-lyrics-container="true">
            Check out <a href="/annotations/123">this annotation</a> in the lyrics
          </div>
        </body>
        </html>
      `;

      mockFetch.mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(mockHtml),
      } as Response);

      const result = await scrapeLyrics("https://genius.com/test-lyrics");

      expect(result).not.toBeNull();
      expect(result).toContain("this annotation");
      expect(result).not.toContain("<a");
      expect(result).not.toContain("href");
    });
  });

  describe("getLyrics", () => {
    it("combines search and scrape into full result", async () => {
      const { getLyrics } = await import("./genius");

      // Mock search response
      mockFetch.mockResolvedValueOnce(
        createMockResponse({
          response: {
            hits: [
              {
                result: {
                  id: 12345,
                  title: "Test Song",
                  title_with_featured: "Test Song",
                  url: "https://genius.com/Artist-test-song-lyrics",
                  path: "/Artist-test-song-lyrics",
                  primary_artist: {
                    id: 1,
                    name: "Test Artist",
                    image_url: "https://example.com/artist.jpg",
                  },
                  song_art_image_url: "https://example.com/art.jpg",
                  song_art_image_thumbnail_url: "https://example.com/art_thumb.jpg",
                },
              },
            ],
          },
        })
      );

      // Mock getSongById response
      mockFetch.mockResolvedValueOnce(
        createMockResponse({
          response: {
            song: {
              id: 12345,
              title: "Test Song",
              title_with_featured: "Test Song",
              url: "https://genius.com/Artist-test-song-lyrics",
              path: "/Artist-test-song-lyrics",
              description: { plain: "A test song" },
              primary_artist: {
                id: 1,
                name: "Test Artist",
                image_url: "https://example.com/artist.jpg",
              },
              album: { id: 1, name: "Test Album", cover_art_url: "https://example.com/album.jpg" },
              release_date_for_display: "2025",
              song_art_image_url: "https://example.com/art.jpg",
            },
          },
        })
      );

      // Mock scrape response
      mockFetch.mockResolvedValueOnce({
        ok: true,
        text: () =>
          Promise.resolve(`
          <html><body>
            <div data-lyrics-container="true">
              These are the lyrics
            </div>
          </body></html>
        `),
      } as Response);

      const result = await getLyrics("Test Song", "Test Artist");

      expect(result).not.toBeNull();
      expect(result?.song.title).toBe("Test Song");
      expect(result?.song.artist).toBe("Test Artist");
      expect(result?.lyrics).toContain("These are the lyrics");
      expect(result?.lyricsUrl).toBe("https://genius.com/Artist-test-song-lyrics");
    });

    it("returns null when song not found", async () => {
      const { getLyrics } = await import("./genius");

      mockFetch.mockResolvedValueOnce(
        createMockResponse({
          response: {
            hits: [],
          },
        })
      );

      const result = await getLyrics("Nonexistent Song");

      expect(result).toBeNull();
    });
  });

  describe("missing access token", () => {
    it("throws error when GENIUS_ACCESS_TOKEN is missing", async () => {
      vi.stubEnv("GENIUS_ACCESS_TOKEN", "");

      const { searchSong } = await import("./genius");

      await expect(searchSong("Test Song")).rejects.toThrow(
        "GENIUS_ACCESS_TOKEN"
      );
    });
  });
});
