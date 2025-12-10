/**
 * Lyrics API Route
 *
 * GET /api/lyrics?title=<song>&artist=<artist>
 *
 * Searches Genius for song lyrics and returns them along with metadata.
 */

import { NextRequest, NextResponse } from "next/server";
import { getLyrics } from "@/lib/genius";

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
    const result = await getLyrics(title, artist || undefined);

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

    return NextResponse.json(result, {
      headers: {
        "Cache-Control": `public, s-maxage=${CACHE_DURATION}, stale-while-revalidate`,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Lyrics API error:", message);

    return NextResponse.json(
      { error: "Failed to fetch lyrics", details: message },
      { status: 500 }
    );
  }
}
