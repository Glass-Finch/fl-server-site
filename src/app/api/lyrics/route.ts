/**
 * Lyrics API Route
 *
 * GET /api/lyrics?title=<song>&artist=<artist>
 *
 * Searches LRCLIB for song lyrics and returns them.
 * LRCLIB is free, no API key needed, no rate limits.
 */

import { NextRequest, NextResponse } from "next/server";
import { searchLyrics } from "@/lib/lrclib";

// Cache lyrics for 1 hour
const CACHE_DURATION = 60 * 60;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const title = searchParams.get("title");
  const artist = searchParams.get("artist");

  if (!title) {
    return NextResponse.json(
      { error: "Missing required parameter: title" },
      { status: 400 }
    );
  }

  try {
    const result = await searchLyrics(title, artist || undefined);

    if (!result) {
      return NextResponse.json(
        {
          error: "Song not found",
          title,
          artist,
        },
        { status: 404 }
      );
    }

    // Return in a format compatible with LyricsPanel
    return NextResponse.json(
      {
        trackName: result.trackName,
        artistName: result.artistName,
        albumName: result.albumName,
        lyrics: result.lyrics,
        syncedLyrics: result.syncedLyrics,
        instrumental: result.instrumental,
      },
      {
        headers: {
          "Cache-Control": `public, s-maxage=${CACHE_DURATION}, stale-while-revalidate`,
        },
      }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Lyrics API error:", message);

    return NextResponse.json(
      { error: "Failed to fetch lyrics", details: message },
      { status: 500 }
    );
  }
}
