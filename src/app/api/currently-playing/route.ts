/**
 * Currently Playing API - returns what's actually playing on user's Spotify
 *
 * GET /api/currently-playing
 * Returns current track info or null if nothing playing
 */

import { NextResponse } from "next/server";
import { getCurrentlyPlaying } from "../../../lib/spotify";

export async function GET(): Promise<NextResponse> {
  try {
    const playing = await getCurrentlyPlaying();

    if (!playing) {
      return NextResponse.json({ playing: false, track: null });
    }

    return NextResponse.json({
      playing: playing.isPlaying,
      track: {
        name: playing.track.name,
        artists: playing.track.artists.map((a) => a.name).join(", "),
        trackId: playing.track.id,
        spotifyUrl: playing.track.external_urls?.spotify || null,
      },
      progressMs: playing.progressMs,
    });
  } catch (error) {
    console.error("Currently playing error:", error);
    return NextResponse.json(
      { error: "Failed to get currently playing" },
      { status: 500 }
    );
  }
}
