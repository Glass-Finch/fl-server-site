/**
 * Spotify Token API Route Tests
 *
 * Tests for token refresh, validation, and error handling.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { GET } from "./route";
import { getSpotifyTokens, saveSpotifyTokens } from "@/lib/supabase";

// Mock Supabase
vi.mock("@/lib/supabase", () => ({
  getSpotifyTokens: vi.fn(),
  saveSpotifyTokens: vi.fn(),
}));

// Mock fetch
const mockFetch = vi.fn();

const originalEnv = { ...process.env };

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
  vi.clearAllMocks();
  process.env.SPOTIFY_CLIENT_ID = "test-client-id";
  process.env.SPOTIFY_CLIENT_SECRET = "test-client-secret";
  process.env.SPOTIFY_REFRESH_TOKEN = "test-refresh-token";
  vi.mocked(getSpotifyTokens).mockResolvedValue(null);
  vi.mocked(saveSpotifyTokens).mockResolvedValue();
});

afterEach(() => {
  vi.unstubAllGlobals();
  process.env = { ...originalEnv };
});

describe("GET /api/spotify-token", () => {
  describe("Credential Validation", () => {
    it("returns 500 when SPOTIFY_CLIENT_ID is missing", async () => {
      delete process.env.SPOTIFY_CLIENT_ID;

      const response = await GET();
      const json = await response.json();

      expect(response.status).toBe(500);
      expect(json.error).toBe("Spotify credentials not configured");
    });

    it("returns 500 when SPOTIFY_CLIENT_SECRET is missing", async () => {
      delete process.env.SPOTIFY_CLIENT_SECRET;

      const response = await GET();
      const json = await response.json();

      expect(response.status).toBe(500);
      expect(json.error).toBe("Spotify credentials not configured");
    });

    it("returns 500 when no refresh token available", async () => {
      delete process.env.SPOTIFY_REFRESH_TOKEN;
      vi.mocked(getSpotifyTokens).mockResolvedValue(null);

      const response = await GET();
      const json = await response.json();

      expect(response.status).toBe(500);
      expect(json.error).toBe("No refresh token available");
    });
  });

  describe("Token Refresh", () => {
    it("returns access token on successful refresh", async () => {
      // Mock successful token refresh
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
          }),
      });
      // Mock successful scope validation (204 = no active player)
      mockFetch.mockResolvedValueOnce({
        status: 204,
        ok: false,
      });

      const response = await GET();
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.access_token).toBe("new-access-token");
      expect(json.expires_in).toBe(3600);
      expect(response.headers.get("Cache-Control")).toBe(
        "no-store, no-cache, must-revalidate"
      );
    });

    it("uses refresh token from Supabase if available", async () => {
      vi.mocked(getSpotifyTokens).mockResolvedValue({
        access_token: "old-access",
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
      mockFetch.mockResolvedValueOnce({ status: 200, ok: true });

      await GET();

      // Verify the correct refresh token was used
      expect(mockFetch).toHaveBeenCalledWith(
        "https://accounts.spotify.com/api/token",
        expect.objectContaining({
          body: expect.any(URLSearchParams),
        })
      );

      const callBody = mockFetch.mock.calls[0][1].body as URLSearchParams;
      expect(callBody.get("refresh_token")).toBe("supabase-refresh-token");
    });

    it("falls back to env var when Supabase fails", async () => {
      vi.mocked(getSpotifyTokens).mockRejectedValue(new Error("DB error"));

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
          }),
      });
      mockFetch.mockResolvedValueOnce({ status: 204, ok: false });

      const response = await GET();
      expect(response.status).toBe(200);
    });

    it("returns error status on token refresh failure", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: () => Promise.resolve("Invalid refresh token"),
      });

      const response = await GET();
      const json = await response.json();

      expect(response.status).toBe(401);
      expect(json.error).toBe("Failed to get access token");
    });

    it("saves new tokens to Supabase", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            refresh_token: "new-refresh-token",
            expires_in: 3600,
          }),
      });
      mockFetch.mockResolvedValueOnce({ status: 200, ok: true });

      await GET();

      expect(saveSpotifyTokens).toHaveBeenCalledWith({
        access_token: "new-access-token",
        refresh_token: "new-refresh-token",
        // Validate ISO timestamp format (e.g., "2024-06-15T12:00:00.000Z")
        token_expires_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
      });
    });

    it("preserves original refresh token if no new one provided", async () => {
      vi.mocked(getSpotifyTokens).mockResolvedValue({
        access_token: "old-access",
        refresh_token: "original-refresh-token",
        token_expires_at: new Date().toISOString(),
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
            // No refresh_token in response
          }),
      });
      mockFetch.mockResolvedValueOnce({ status: 200, ok: true });

      await GET();

      expect(saveSpotifyTokens).toHaveBeenCalledWith(
        expect.objectContaining({
          refresh_token: "original-refresh-token",
        })
      );
    });

    it("continues on Supabase save failure", async () => {
      vi.mocked(saveSpotifyTokens).mockRejectedValue(new Error("Save failed"));

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
          }),
      });
      mockFetch.mockResolvedValueOnce({ status: 200, ok: true });

      const response = await GET();
      expect(response.status).toBe(200);
    });

    it("returns 500 for network errors", async () => {
      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      const response = await GET();
      const json = await response.json();

      expect(response.status).toBe(500);
      expect(json.error).toBe("Internal server error");
    });
  });

  describe("Token Scope Validation", () => {
    it("succeeds when scope validation returns 200", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
          }),
      });
      // Scope validation returns 200 (player active)
      mockFetch.mockResolvedValueOnce({ status: 200, ok: true });

      const response = await GET();
      expect(response.status).toBe(200);
    });

    it("succeeds when scope validation returns 204", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
          }),
      });
      // Scope validation returns 204 (no active player, but scopes valid)
      mockFetch.mockResolvedValueOnce({ status: 204, ok: false });

      const response = await GET();
      expect(response.status).toBe(200);
    });

    it("warns but succeeds when scope validation returns 403", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
          }),
      });
      // Scope validation returns 403 (missing scopes - warn only)
      mockFetch.mockResolvedValueOnce({
        status: 403,
        ok: false,
        text: () => Promise.resolve("Insufficient scope"),
      });

      const response = await GET();
      expect(response.status).toBe(200);
    });

    it("warns but succeeds when scope validation returns 401", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
          }),
      });
      // Scope validation returns 401 (warn only, may be race condition)
      mockFetch.mockResolvedValueOnce({
        status: 401,
        ok: false,
      });

      const response = await GET();
      expect(response.status).toBe(200);
    });

    it("warns but succeeds for other validation errors", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
          }),
      });
      // Scope validation returns 500
      mockFetch.mockResolvedValueOnce({
        status: 500,
        ok: false,
        text: () => Promise.resolve("Server error"),
      });

      const response = await GET();
      expect(response.status).toBe(200);
    });

    it("warns but succeeds when validation fetch fails", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
          }),
      });
      // Scope validation network error
      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      const response = await GET();
      expect(response.status).toBe(200);
    });
  });
});
