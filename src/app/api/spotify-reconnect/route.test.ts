/**
 * Spotify Reconnect API Route Tests (Issue #218)
 *
 * Spotify and Supabase writes are the only things mocked.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";
import { saveSpotifyTokens } from "@/lib/supabase";

vi.mock("@/lib/supabase", () => ({
  saveSpotifyTokens: vi.fn(),
  insertLog: vi.fn(),
}));

const mockFetch = vi.fn();
const originalEnv = { ...process.env };
const CODE = "AQDIHnxN_abc-123_defGHI456jklMNO789";
const NOW = new Date("2026-12-23T12:00:00.000Z");

function post(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/spotify-reconnect", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status });
}

function spotifyAnswers(ownerId: string, tokens: Record<string, unknown>): void {
  mockFetch.mockImplementation((url: string) => {
    if (url === "https://accounts.spotify.com/api/token") {
      return Promise.resolve(json(tokens));
    }
    if (url === "https://api.spotify.com/v1/me") {
      return Promise.resolve(json({ id: "maki", display_name: "King Maki" }));
    }
    return Promise.resolve(json({ owner: { id: ownerId } }));
  });
}

const GOOD_TOKENS = { access_token: "new-access", refresh_token: "new-refresh", expires_in: 3600 };

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  process.env.SPOTIFY_CLIENT_ID = "test-client-id";
  process.env.SPOTIFY_CLIENT_SECRET = "test-client-secret";
  process.env.SPOTIFY_PLAYLIST_ID = "playlist-1";
  vi.mocked(saveSpotifyTokens).mockResolvedValue();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  process.env = { ...originalEnv };
});

describe("POST /api/spotify-reconnect", () => {
  it("returns 500 when Spotify credentials are missing", async () => {
    delete process.env.SPOTIFY_CLIENT_SECRET;

    const response = await POST(post({ pasted: CODE }));

    expect(response.status).toBe(500);
    expect((await response.json()).error).toBe("Spotify credentials not configured");
  });

  it("returns 400 when the body is not JSON", async () => {
    const response = await POST(post("not json"));

    expect(response.status).toBe(400);
    expect(mockFetch).toHaveBeenCalledTimes(0);
  });

  it("returns 400 when nothing pasted contains a code", async () => {
    const response = await POST(post({ pasted: "error=access_denied" }));

    expect(response.status).toBe(400);
    expect(mockFetch).toHaveBeenCalledTimes(0);
  });

  it("trades the code with the registered redirect and saves the new tokens", async () => {
    spotifyAnswers("maki", GOOD_TOKENS);

    const response = await POST(post({ pasted: `https://httpbin.org/anything?code=${CODE}` }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, account: "King Maki" });

    const [tokenUrl, tokenInit] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(tokenUrl).toBe("https://accounts.spotify.com/api/token");
    expect((tokenInit.body as URLSearchParams).toString()).toBe(
      `grant_type=authorization_code&code=${CODE}&redirect_uri=https%3A%2F%2Fhttpbin.org%2Fanything`
    );
    expect((tokenInit.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from("test-client-id:test-client-secret").toString("base64")}`
    );
    expect(saveSpotifyTokens).toHaveBeenCalledWith({
      access_token: "new-access",
      refresh_token: "new-refresh",
      token_expires_at: "2026-12-23T12:59:00.000Z",
    });
  });

  it("returns 502 and saves nothing when Spotify rejects the code", async () => {
    mockFetch.mockResolvedValue(json({ error: "invalid_grant" }, 400));

    const response = await POST(post({ pasted: CODE }));

    expect(response.status).toBe(502);
    expect(saveSpotifyTokens).toHaveBeenCalledTimes(0);
  });

  it("returns 502 when Spotify sends no refresh token", async () => {
    spotifyAnswers("maki", { access_token: "new-access", expires_in: 3600 });

    const response = await POST(post({ pasted: CODE }));

    expect(response.status).toBe(502);
    expect(saveSpotifyTokens).toHaveBeenCalledTimes(0);
  });

  it("returns 403 and saves nothing for an account that does not own the playlist", async () => {
    spotifyAnswers("someone-else", GOOD_TOKENS);

    const response = await POST(post({ pasted: CODE }));

    expect(response.status).toBe(403);
    expect(saveSpotifyTokens).toHaveBeenCalledTimes(0);
  });

  it("saves with a warning when Spotify will not show the playlist", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url === "https://accounts.spotify.com/api/token") {
        return Promise.resolve(json(GOOD_TOKENS));
      }
      if (url === "https://api.spotify.com/v1/me") {
        return Promise.resolve(json({ id: "maki", display_name: "King Maki" }));
      }
      return Promise.resolve(json({ error: { status: 404, message: "Resource not found" } }, 404));
    });

    const response = await POST(post({ pasted: CODE }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      account: "King Maki",
      warning:
        "Spotify would not show this account the playlist, so the next sync may still fail. Check that you approved with the account that owns the playlist.",
    });
    expect(saveSpotifyTokens).toHaveBeenCalledWith({
      access_token: "new-access",
      refresh_token: "new-refresh",
      token_expires_at: "2026-12-23T12:59:00.000Z",
    });
  });

  it("returns 500 with the reason when saving fails", async () => {
    spotifyAnswers("maki", GOOD_TOKENS);
    vi.mocked(saveSpotifyTokens).mockRejectedValueOnce(new Error("DB error"));

    const response = await POST(post({ pasted: CODE }));

    expect(response.status).toBe(500);
    expect((await response.json()).error).toBe("DB error");
  });
});
