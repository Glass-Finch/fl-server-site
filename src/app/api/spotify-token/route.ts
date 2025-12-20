/**
 * Spotify Token API for Client-Side SDK
 *
 * GET /api/spotify-token
 * Returns a fresh access token for use with Spotify Web Playback SDK
 *
 * Issue #12: Token endpoint for SDK
 * Issue #81: Uses Supabase token storage with automatic rotation
 * Issue #135: Validates token has required scopes for Web Playback SDK
 */

export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getSpotifyTokens, saveSpotifyTokens } from "@/lib/supabase";
import { logError } from "@/lib/logger";

const SPOTIFY_TOKEN_URL = "https://accounts.spotify.com/api/token";
const SPOTIFY_API_BASE = "https://api.spotify.com/v1";

// Required scopes for Web Playback SDK
const REQUIRED_SCOPES = [
  "streaming",
  "user-read-playback-state",
  "user-modify-playback-state",
  "user-read-currently-playing",
];

/**
 * Validate that the token has required scopes by testing API endpoints
 * Logs warnings but does NOT block token return (non-blocking validation)
 *
 * Note: Previously this was blocking, but investigation showed the token system works
 * and blocking validation was causing false failures. Now warn-only.
 */
async function validateTokenScopes(accessToken: string): Promise<void> {
  try {
    // Test /me/player which requires user-read-playback-state
    // This is a proxy for checking if playback-related scopes are present
    const response = await fetch(`${SPOTIFY_API_BASE}/me/player`, {
      cache: "no-store", // Disable Next.js fetch caching
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    // 204 = no active player, but scopes are valid
    // 200 = player active, scopes valid
    if (response.status === 204 || response.ok) {
      return;
    }

    // 403 Forbidden usually means missing scopes - WARN only
    if (response.status === 403) {
      const errorText = await response.text();
      console.warn(`[WARN] Spotify scope validation 403 (may need re-auth): ${errorText}`);
      console.warn(`[WARN] Required scopes: ${REQUIRED_SCOPES.join(", ")}`);
      return;
    }

    // 401 could be temporary or race condition - WARN only
    if (response.status === 401) {
      console.warn("[WARN] Spotify scope validation returned 401 - token may need refresh");
      return;
    }

    // Other errors - log warning
    console.warn(`[WARN] Spotify scope check returned ${response.status}:`, await response.text());
  } catch (err) {
    // Network error - log and continue
    console.warn("[WARN] Failed to validate token scopes:", err);
  }
}

/**
 * Get the refresh token from Supabase or fall back to env var
 * Local function - intentionally not DRY for testability
 */
async function getRefreshToken(): Promise<string> {
  // Try Supabase first (Issue #81)
  try {
    const storedTokens = await getSpotifyTokens();
    if (storedTokens?.refresh_token) {
      return storedTokens.refresh_token;
    }
  } catch (err) {
    console.warn("Failed to get tokens from Supabase, falling back to env var:", err);
  }

  // Fall back to env var (trim to prevent whitespace issues - caused production outage)
  const envToken = process.env.SPOTIFY_REFRESH_TOKEN?.trim();
  if (!envToken) {
    throw new Error("No refresh token available");
  }
  return envToken;
}

export async function GET(): Promise<NextResponse> {
  // Trim env vars to prevent whitespace issues (caused production outage)
  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim();
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    return NextResponse.json({ error: "Spotify credentials not configured" }, { status: 500 });
  }

  let refreshToken: string;
  try {
    refreshToken = await getRefreshToken();
  } catch {
    return NextResponse.json({ error: "No refresh token available" }, { status: 500 });
  }

  try {
    const response = await fetch(SPOTIFY_TOKEN_URL, {
      method: "POST",
      cache: "no-store", // CRITICAL: Disable Next.js fetch caching to always get fresh tokens
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      await logError("GET /api/spotify-token", new Error(error), { status: response.status });
      return NextResponse.json(
        { error: "Failed to get access token" },
        { status: response.status }
      );
    }

    const data = await response.json();

    // Save tokens to Supabase, including new refresh token if provided (Issue #81)
    // Use 60s buffer to refresh before actual expiry (matches spotify.ts)
    const tokenExpiresAt = Date.now() + (data.expires_in - 60) * 1000;
    const newRefreshToken = data.refresh_token || refreshToken;

    try {
      await saveSpotifyTokens({
        access_token: data.access_token,
        refresh_token: newRefreshToken,
        token_expires_at: new Date(tokenExpiresAt).toISOString(),
      });
    } catch (err) {
      console.warn("Failed to save tokens to Supabase:", err);
    }

    // Validate token has required scopes (Issue #135) - non-blocking, logs warnings only
    await validateTokenScopes(data.access_token);

    // Return token with expiry info
    // Add Cache-Control to prevent browser caching stale tokens
    return NextResponse.json(
      {
        access_token: data.access_token,
        expires_in: data.expires_in,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
          Pragma: "no-cache",
        },
      }
    );
  } catch (error) {
    await logError("GET /api/spotify-token", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
