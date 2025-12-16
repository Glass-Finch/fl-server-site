/**
 * Spotify Token API for Client-Side SDK
 *
 * GET /api/spotify-token
 * Returns a fresh access token for use with Spotify Web Playback SDK
 *
 * Issue #12: Token endpoint for SDK
 * Issue #81: Uses Supabase token storage with automatic rotation
 */

export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getSpotifyTokens, saveSpotifyTokens } from "@/lib/supabase";

const SPOTIFY_TOKEN_URL = "https://accounts.spotify.com/api/token";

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
    return NextResponse.json(
      { error: "Spotify credentials not configured" },
      { status: 500 }
    );
  }

  let refreshToken: string;
  try {
    refreshToken = await getRefreshToken();
  } catch {
    return NextResponse.json(
      { error: "No refresh token available" },
      { status: 500 }
    );
  }

  try {
    const response = await fetch(SPOTIFY_TOKEN_URL, {
      method: "POST",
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
      console.error("Failed to refresh Spotify token:", error);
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

    // Return token with expiry info
    return NextResponse.json({
      access_token: data.access_token,
      expires_in: data.expires_in,
    });
  } catch (error) {
    console.error("Spotify token error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
