/**
 * Spotify Reconnect API (Issue #218)
 *
 * POST /api/spotify-reconnect  { pasted: string }
 * Trades a fresh authorization code for tokens and saves them to Supabase,
 * where the rest of the app reads its refresh token first.
 * An account that Spotify shows is not the playlist's owner is refused. If Spotify
 * will not show the playlist at all, the connection is saved with a warning.
 */

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { saveSpotifyTokens } from "@/lib/supabase";
import { logError } from "@/lib/logger";
import { extractAuthCode, SPOTIFY_RECONNECT_REDIRECT_URI } from "@/lib/spotify-reconnect";

const SPOTIFY_TOKEN_URL = "https://accounts.spotify.com/api/token";
const SPOTIFY_API_BASE = "https://api.spotify.com/v1";
const EXPIRY_BUFFER_SECONDS = 60;

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

interface SpotifyProfile {
  id: string;
  display_name: string | null;
}

interface PlaylistOwner {
  owner: { id: string };
}

async function spotifyGet<T>(path: string, accessToken: string): Promise<T> {
  const response = await fetch(`${SPOTIFY_API_BASE}${path}`, {
    cache: "no-store",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    throw new Error(`Spotify ${path} returned ${response.status}: ${await response.text()}`);
  }
  return (await response.json()) as T;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim();
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET?.trim();
  const playlistId = process.env.SPOTIFY_PLAYLIST_ID?.trim();

  if (!clientId || !clientSecret || !playlistId) {
    return NextResponse.json({ error: "Spotify credentials not configured" }, { status: 500 });
  }

  let pasted: unknown;
  try {
    pasted = ((await request.json()) as { pasted?: unknown }).pasted;
  } catch {
    return NextResponse.json({ error: "Send JSON with a pasted field" }, { status: 400 });
  }

  const code = typeof pasted === "string" ? extractAuthCode(pasted) : null;
  if (!code) {
    return NextResponse.json(
      { error: "No Spotify code found in what you pasted. Copy the whole page and try again." },
      { status: 400 }
    );
  }

  try {
    const tokenResponse = await fetch(SPOTIFY_TOKEN_URL, {
      method: "POST",
      cache: "no-store",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: SPOTIFY_RECONNECT_REDIRECT_URI,
      }),
    });

    if (!tokenResponse.ok) {
      const detail = await tokenResponse.text();
      await logError("POST /api/spotify-reconnect", new Error(detail), {
        status: tokenResponse.status,
      });
      return NextResponse.json(
        {
          error:
            "Spotify turned that code down. Codes last a few minutes and work once, so tap the button for a fresh one.",
        },
        { status: 502 }
      );
    }

    const tokens = (await tokenResponse.json()) as TokenResponse;
    if (!tokens.refresh_token) {
      return NextResponse.json(
        { error: "Spotify did not send a refresh token. Tap the button and approve again." },
        { status: 502 }
      );
    }

    const profile = await spotifyGet<SpotifyProfile>("/me", tokens.access_token);

    // The owner check can only refuse when Spotify shows us the playlist.
    // If the lookup itself fails, connect anyway and say so, rather than lock the owner out.
    let warning: string | undefined;
    try {
      const playlist = await spotifyGet<PlaylistOwner>(
        `/playlists/${playlistId}?fields=owner(id)`,
        tokens.access_token
      );
      if (profile.id !== playlist.owner.id) {
        return NextResponse.json(
          { error: "That Spotify account does not own the playlist this site follows." },
          { status: 403 }
        );
      }
    } catch (error) {
      await logError("POST /api/spotify-reconnect playlist check", error);
      warning =
        "Spotify would not show this account the playlist, so the next sync may still fail. Check that you approved with the account that owns the playlist.";
    }

    const expiresAt = Date.now() + (tokens.expires_in - EXPIRY_BUFFER_SECONDS) * 1000;
    await saveSpotifyTokens({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      token_expires_at: new Date(expiresAt).toISOString(),
    });

    return NextResponse.json({ ok: true, account: profile.display_name ?? profile.id, warning });
  } catch (error) {
    await logError("POST /api/spotify-reconnect", error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
