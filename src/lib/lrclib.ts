/**
 * LRCLIB API Client
 *
 * Free lyrics API with no rate limiting and no API key required.
 * https://lrclib.net/docs
 *
 * Returns both plain lyrics and synced lyrics (LRC format).
 */

const LRCLIB_API_BASE = "https://lrclib.net/api";

interface LrcLibResult {
  id: number;
  name: string;
  trackName: string;
  artistName: string;
  albumName: string | null;
  duration: number;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

export interface LyricsResult {
  trackName: string;
  artistName: string;
  albumName: string | null;
  duration: number;
  lyrics: string | null;
  syncedLyrics: string | null;
  instrumental: boolean;
}

/**
 * Search for lyrics by track name and artist
 *
 * @param trackName - Song title
 * @param artistName - Artist name (optional but recommended)
 * @returns LyricsResult or null if not found
 */
export async function searchLyrics(
  trackName: string,
  artistName?: string
): Promise<LyricsResult | null> {
  const params = new URLSearchParams({ track_name: trackName });
  if (artistName) {
    params.append("artist_name", artistName);
  }

  const url = `${LRCLIB_API_BASE}/search?${params}`;

  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": "fl-server-site/1.0 (https://fl-server-site.vercel.app)",
      },
    });

    if (!response.ok) {
      console.error(`LRCLIB search failed: ${response.status}`);
      return null;
    }

    const results: LrcLibResult[] = await response.json();

    if (!results || results.length === 0) {
      console.log(`No LRCLIB results for: ${trackName} by ${artistName}`);
      return null;
    }

    // Find best match - prefer results with lyrics
    let bestResult = results[0];
    for (const result of results) {
      // Prefer results with actual lyrics
      if (result.plainLyrics && !bestResult.plainLyrics) {
        bestResult = result;
        continue;
      }
      // Prefer synced lyrics
      if (result.syncedLyrics && !bestResult.syncedLyrics) {
        bestResult = result;
        continue;
      }
      // Prefer exact artist match
      if (artistName) {
        const searchArtist = artistName.toLowerCase();
        const resultArtist = result.artistName.toLowerCase();
        const bestArtist = bestResult.artistName.toLowerCase();

        if (resultArtist === searchArtist && bestArtist !== searchArtist) {
          bestResult = result;
        }
      }
    }

    return {
      trackName: bestResult.trackName,
      artistName: bestResult.artistName,
      albumName: bestResult.albumName,
      duration: bestResult.duration,
      lyrics: bestResult.plainLyrics,
      syncedLyrics: bestResult.syncedLyrics,
      instrumental: bestResult.instrumental,
    };
  } catch (error) {
    console.error("Error searching LRCLIB:", error);
    return null;
  }
}

/**
 * Get lyrics by exact match (track, artist, album, duration)
 * More precise but requires exact information
 */
export async function getLyrics(
  trackName: string,
  artistName: string,
  albumName?: string,
  duration?: number
): Promise<LyricsResult | null> {
  const params = new URLSearchParams({
    track_name: trackName,
    artist_name: artistName,
  });
  if (albumName) params.append("album_name", albumName);
  if (duration) params.append("duration", Math.round(duration).toString());

  const url = `${LRCLIB_API_BASE}/get?${params}`;

  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": "fl-server-site/1.0 (https://fl-server-site.vercel.app)",
      },
    });

    if (response.status === 404) {
      // Not found, try search instead
      return searchLyrics(trackName, artistName);
    }

    if (!response.ok) {
      console.error(`LRCLIB get failed: ${response.status}`);
      return null;
    }

    const result: LrcLibResult = await response.json();

    return {
      trackName: result.trackName,
      artistName: result.artistName,
      albumName: result.albumName,
      duration: result.duration,
      lyrics: result.plainLyrics,
      syncedLyrics: result.syncedLyrics,
      instrumental: result.instrumental,
    };
  } catch (error) {
    console.error("Error getting lyrics from LRCLIB:", error);
    return null;
  }
}

/**
 * Parse synced lyrics (LRC format) to array of timed lines
 *
 * @param syncedLyrics - LRC format string
 * @returns Array of { time: number (ms), text: string }
 */
export function parseSyncedLyrics(
  syncedLyrics: string
): Array<{ time: number; text: string }> {
  const lines: Array<{ time: number; text: string }> = [];
  const regex = /\[(\d{2}):(\d{2})\.(\d{2})\]\s*(.*)/g;

  let match;
  while ((match = regex.exec(syncedLyrics)) !== null) {
    const minutes = parseInt(match[1], 10);
    const seconds = parseInt(match[2], 10);
    const centiseconds = parseInt(match[3], 10);
    const text = match[4].trim();

    const time = minutes * 60000 + seconds * 1000 + centiseconds * 10;
    lines.push({ time, text });
  }

  return lines.sort((a, b) => a.time - b.time);
}
