/**
 * Lyrics API Route Tests
 *
 * Tests for the lyrics fetching endpoint
 */

import { describe, it, expect, vi, beforeEach, afterEach, Mock } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";

// Mock Supabase for logger
vi.mock("@/lib/supabase", () => ({
  insertLog: vi.fn(),
}));

// Mock global fetch
const mockFetch = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

// Helper to create test request
function createRequest(params: { title?: string; artist?: string }): NextRequest {
  const url = new URL("http://localhost/api/lyrics");
  if (params.title) url.searchParams.set("title", params.title);
  if (params.artist) url.searchParams.set("artist", params.artist);
  return new NextRequest(url, { method: "GET" });
}

describe("GET /api/lyrics", () => {
  describe("parameter validation", () => {
    it("returns 400 when title parameter is missing", async () => {
      const request = createRequest({});

      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("Missing title parameter");
    });

    it("allows request without artist parameter", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            id: 1,
            trackName: "Test Track",
            artistName: "Test Artist",
            plainLyrics: "Test lyrics",
            syncedLyrics: null,
            instrumental: false,
          }),
      });

      const request = createRequest({ title: "Test Track" });
      const response = await GET(request);

      expect(response.status).toBe(200);
      // Should only include track_name in params
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("track_name=Test+Track"),
        expect.any(Object)
      );
    });

    it("includes artist parameter when provided", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            id: 1,
            trackName: "Test Track",
            artistName: "Test Artist",
            plainLyrics: "Test lyrics",
            syncedLyrics: null,
            instrumental: false,
          }),
      });

      const request = createRequest({ title: "Test Track", artist: "Test Artist" });
      await GET(request);

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("artist_name=Test+Artist"),
        expect.any(Object)
      );
    });
  });

  describe("successful lyrics fetch", () => {
    it("returns plain lyrics when available", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            id: 123,
            trackName: "Blinding Lights",
            artistName: "The Weeknd",
            albumName: "After Hours",
            plainLyrics: "I've been tryna call...",
            syncedLyrics: null,
            instrumental: false,
          }),
      });

      const request = createRequest({ title: "Blinding Lights", artist: "The Weeknd" });
      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.lyrics).toBe("I've been tryna call...");
      expect(json.trackName).toBe("Blinding Lights");
      expect(json.artistName).toBe("The Weeknd");
      expect(json.albumName).toBe("After Hours");
      expect(json.instrumental).toBe(false);
    });

    it("returns synced lyrics when available", async () => {
      const syncedLyrics = "[00:15.50]First line\n[00:20.00]Second line";
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            id: 456,
            trackName: "Test Track",
            artistName: "Test Artist",
            albumName: null,
            plainLyrics: "Plain text",
            syncedLyrics,
            instrumental: false,
          }),
      });

      const request = createRequest({ title: "Test Track" });
      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.syncedLyrics).toBe(syncedLyrics);
    });

    it("returns null for missing lyrics", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            id: 789,
            trackName: "Some Track",
            artistName: "Some Artist",
            albumName: null,
            plainLyrics: null,
            syncedLyrics: null,
            instrumental: false,
          }),
      });

      const request = createRequest({ title: "Some Track" });
      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.lyrics).toBeNull();
      expect(json.syncedLyrics).toBeNull();
    });
  });

  describe("instrumental tracks", () => {
    it("returns instrumental flag for instrumental tracks", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            id: 999,
            trackName: "Classical Piece",
            artistName: "Orchestra",
            albumName: "Symphony",
            plainLyrics: null,
            syncedLyrics: null,
            instrumental: true,
          }),
      });

      const request = createRequest({ title: "Classical Piece" });
      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.instrumental).toBe(true);
      expect(json.lyrics).toBeNull();
      expect(json.syncedLyrics).toBeNull();
    });
  });

  describe("error handling", () => {
    it("returns 404 when lyrics not found", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
      });

      const request = createRequest({ title: "Unknown Track" });
      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(404);
      expect(json.error).toBe("Lyrics not found");
      expect(json.lyrics).toBeNull();
      expect(json.syncedLyrics).toBeNull();
    });

    it("returns error status for API errors", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
      });

      const request = createRequest({ title: "Some Track" });
      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(500);
      expect(json.error).toBe("Failed to fetch lyrics");
    });

    it("returns 500 for network errors", async () => {
      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      const request = createRequest({ title: "Some Track" });
      const response = await GET(request);
      const json = await response.json();

      expect(response.status).toBe(500);
      expect(json.error).toBe("Internal server error");
    });

    it("returns 429 for rate limiting with Retry-After header", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 429,
        headers: new Map([["Retry-After", "30"]]),
      });

      const request = createRequest({ title: "Some Track" });
      const response = await GET(request);
      const json = await response.json();

      // Should pass through the API status with Retry-After header
      expect(response.status).toBe(429);
      expect(json.error).toBe("Rate limited by lyrics service");
      expect(response.headers.get("Retry-After")).toBe("30");
    });
  });

  describe("API request format", () => {
    it("sends correct User-Agent header", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            id: 1,
            trackName: "Test",
            artistName: "Artist",
            plainLyrics: "Lyrics",
            syncedLyrics: null,
            instrumental: false,
          }),
      });

      const request = createRequest({ title: "Test" });
      await GET(request);

      expect(mockFetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          headers: expect.objectContaining({
            "User-Agent": "AudioQueendom/1.0",
          }),
        })
      );
    });

    it("calls correct LRCLIB API endpoint", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            id: 1,
            trackName: "Test",
            artistName: "Artist",
            plainLyrics: "Lyrics",
            syncedLyrics: null,
            instrumental: false,
          }),
      });

      const request = createRequest({ title: "Test" });
      await GET(request);

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("https://lrclib.net/api/get"),
        expect.any(Object)
      );
    });
  });
});
