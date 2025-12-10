/**
 * Audio Features API for Waveform Fallback
 *
 * GET /api/audio-features?trackId=xxx
 * Returns tempo, energy, etc. for driving fallback waveform animation
 *
 * Issue #14: Implement fallback audio animation
 */

import { NextRequest, NextResponse } from "next/server";
import { getAudioFeatures } from "@/lib/spotify";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const trackId = request.nextUrl.searchParams.get("trackId");

  if (!trackId) {
    return NextResponse.json(
      { error: "Missing trackId parameter" },
      { status: 400 }
    );
  }

  try {
    const features = await getAudioFeatures(trackId);

    if (!features) {
      return NextResponse.json(
        { error: "Audio features not found" },
        { status: 404 }
      );
    }

    return NextResponse.json(features);
  } catch (error) {
    console.error("Audio features error:", error);
    return NextResponse.json(
      { error: "Failed to fetch audio features" },
      { status: 500 }
    );
  }
}
