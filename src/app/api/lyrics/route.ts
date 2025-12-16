/**
 * Lyrics API - fetches lyrics from LRCLIB
 *
 * GET /api/lyrics?title=Song%20Name&artist=Artist%20Name
 * Returns both plain and synced lyrics
 */

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

const LRCLIB_API = "https://lrclib.net/api/get";

interface LrclibResponse {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string | null;
  duration: number;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const title = request.nextUrl.searchParams.get("title");
  const artist = request.nextUrl.searchParams.get("artist");

  if (!title) {
    return NextResponse.json(
      { error: "Missing title parameter" },
      { status: 400 }
    );
  }

  try {
    const params = new URLSearchParams({
      track_name: title,
      ...(artist && { artist_name: artist }),
    });

    const response = await fetch(`${LRCLIB_API}?${params}`, {
      headers: {
        "User-Agent": "AudioQueendom/1.0",
      },
    });

    if (response.status === 404) {
      return NextResponse.json(
        { error: "Lyrics not found", lyrics: null, syncedLyrics: null },
        { status: 404 }
      );
    }

    if (!response.ok) {
      return NextResponse.json(
        { error: "Failed to fetch lyrics" },
        { status: response.status }
      );
    }

    const data: LrclibResponse = await response.json();

    if (data.instrumental) {
      return NextResponse.json({
        instrumental: true,
        lyrics: null,
        syncedLyrics: null,
        trackName: data.trackName,
        artistName: data.artistName,
        albumName: data.albumName,
      });
    }

    return NextResponse.json({
      lyrics: data.plainLyrics || null,
      syncedLyrics: data.syncedLyrics || null,
      trackName: data.trackName,
      artistName: data.artistName,
      albumName: data.albumName,
      instrumental: false,
    });
  } catch (error) {
    console.error("Lyrics fetch error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
