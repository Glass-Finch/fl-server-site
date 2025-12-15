/**
 * Spotify Token API Route Tests
 *
 * Tests for the Spotify access token refresh endpoint
 * Issue #81: Tests Supabase token storage integration
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { GET } from "./route";

// Mock Supabase functions
vi.mock("@/lib/supabase", () => ({
  getSpotifyTokens: vi.fn(),
  saveSpotifyTokens: vi.fn(),
}));

import { getSpotifyTokens, saveSpotifyTokens } from "@/lib/supabase";

const mockGetSpotifyTokens = vi.mocked(getSpotifyTokens);
const mockSaveSpotifyTokens = vi.mocked(saveSpotifyTokens);

// Mock global fetch
const mockFetch = vi.fn();

// Store original env
const originalEnv = { ...process.env };

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
  // Reset env
  process.env.SPOTIFY_CLIENT_ID = "test-client-id";
  process.env.SPOTIFY_CLIENT_SECRET = "test-client-secret";
  process.env.SPOTIFY_REFRESH_TOKEN = "test-refresh-token";
  // Default: no token in Supabase
  mockGetSpotifyTokens.mockResolvedValue(null);
  mockSaveSpotifyTokens.mockResolvedValue();
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  // Restore env
  process.env = { ...originalEnv };
});

describe("GET /api/spotify-token", () => {
  describe("environment validation", () => {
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

    it("returns 500 when no refresh token available (env and Supabase)", async () => {
      delete process.env.SPOTIFY_REFRESH_TOKEN;
      mockGetSpotifyTokens.mockResolvedValue(null);

      const response = await GET();
      const json = await response.json();

      expect(response.status).toBe(500);
      expect(json.error).toBe("No refresh token available");
    });
  });

  describe("Supabase token storage (Issue #81)", () => {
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

      await GET();

      // Verify it used the Supabase token, not env var
      const callArgs = mockFetch.mock.calls[0];
      const body = callArgs[1].body as URLSearchParams;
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

      await GET();

      const callArgs = mockFetch.mock.calls[0];
      const body = callArgs[1].body as URLSearchParams;
      expect(body.get("refresh_token")).toBe("test-refresh-token");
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

      await GET();

      const callArgs = mockFetch.mock.calls[0];
      const body = callArgs[1].body as URLSearchParams;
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

      await GET();

      expect(mockSaveSpotifyTokens).toHaveBeenCalledWith(
        expect.objectContaining({
          access_token: "new-access-token",
          refresh_token: "test-refresh-token",
        })
      );
    });

    it("saves new refresh token when Spotify returns one (token rotation)", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token",
            expires_in: 3600,
            refresh_token: "rotated-refresh-token",
          }),
      });

      await GET();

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

      const response = await GET();
      const json = await response.json();

      // Should still return success
      expect(response.status).toBe(200);
      expect(json.access_token).toBe("new-access-token");
    });
  });

  describe("successful token refresh", () => {
    it("returns access token on success", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-access-token-123",
            expires_in: 3600,
            token_type: "Bearer",
          }),
      });

      const response = await GET();
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.access_token).toBe("new-access-token-123");
      expect(json.expires_in).toBe(3600);
    });

    it("does not expose refresh token in response", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new-token",
            expires_in: 3600,
            refresh_token: "should-not-be-in-response",
          }),
      });

      const response = await GET();
      const json = await response.json();

      expect(json.refresh_token).toBeUndefined();
    });
  });

  describe("API request format", () => {
    it("sends POST request to Spotify token endpoint", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "token",
            expires_in: 3600,
          }),
      });

      await GET();

      expect(mockFetch).toHaveBeenCalledWith(
        "https://accounts.spotify.com/api/token",
        expect.objectContaining({
          method: "POST",
        })
      );
    });

    it("sends correct Content-Type header", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "token",
            expires_in: 3600,
          }),
      });

      await GET();

      expect(mockFetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          headers: expect.objectContaining({
            "Content-Type": "application/x-www-form-urlencoded",
          }),
        })
      );
    });

    it("sends Basic auth header with encoded credentials", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "token",
            expires_in: 3600,
          }),
      });

      await GET();

      // Base64 of "test-client-id:test-client-secret"
      const expectedAuth = Buffer.from("test-client-id:test-client-secret").toString("base64");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: `Basic ${expectedAuth}`,
          }),
        })
      );
    });

    it("sends refresh_token grant type in body", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "token",
            expires_in: 3600,
          }),
      });

      await GET();

      expect(mockFetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          body: expect.any(URLSearchParams),
        })
      );

      // Verify the body content
      const callArgs = mockFetch.mock.calls[0];
      const body = callArgs[1].body as URLSearchParams;
      expect(body.get("grant_type")).toBe("refresh_token");
      expect(body.get("refresh_token")).toBe("test-refresh-token");
    });
  });

  describe("error handling", () => {
    it("returns API error status when Spotify returns error", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        text: () => Promise.resolve("Invalid refresh token"),
      });

      const response = await GET();
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("Failed to get access token");
    });

    it("returns 401 for invalid credentials", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: () => Promise.resolve("Invalid client"),
      });

      const response = await GET();
      const json = await response.json();

      expect(response.status).toBe(401);
      expect(json.error).toBe("Failed to get access token");
    });

    it("returns 500 for network errors", async () => {
      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      const response = await GET();
      const json = await response.json();

      expect(response.status).toBe(500);
      expect(json.error).toBe("Internal server error");
    });

    it("returns 500 for rate limiting", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 429,
        text: () => Promise.resolve("Rate limited"),
      });

      const response = await GET();
      const json = await response.json();

      expect(response.status).toBe(429);
      expect(json.error).toBe("Failed to get access token");
    });
  });
});
