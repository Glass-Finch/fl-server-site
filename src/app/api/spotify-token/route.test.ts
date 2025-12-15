/**
 * Spotify Token API Route Tests
 *
 * MINIMAL tests - only for scenarios that can't be tested with real API.
 * See spotify.integration.test.ts for comprehensive real-API tests.
 *
 * Per CLAUDE.md: "Real APIs for read-only operations"
 * These tests exist ONLY for network failures (can't trigger with real API)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { GET } from "./route";

// Mock Supabase - writes modify state, so mock per CLAUDE.md
vi.mock("@/lib/supabase", () => ({
  getSpotifyTokens: vi.fn().mockResolvedValue(null),
  saveSpotifyTokens: vi.fn().mockResolvedValue(undefined),
}));

// Mock fetch for network failure test
const mockFetch = vi.fn();

const originalEnv = { ...process.env };

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
  process.env.SPOTIFY_CLIENT_ID = "test-client-id";
  process.env.SPOTIFY_CLIENT_SECRET = "test-client-secret";
  process.env.SPOTIFY_REFRESH_TOKEN = "test-refresh-token";
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  process.env = { ...originalEnv };
});

describe("GET /api/spotify-token - Network Failure", () => {
  it("returns 500 for network errors", async () => {
    // This is the ONE case we can't test with real API
    mockFetch.mockRejectedValueOnce(new Error("Network error"));

    const response = await GET();
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.error).toBe("Internal server error");
  });
});
