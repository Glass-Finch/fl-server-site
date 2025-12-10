/**
 * Genius API Client
 *
 * Fetches song lyrics and metadata from Genius.com
 *
 * Required env vars:
 * - GENIUS_ACCESS_TOKEN
 */

const GENIUS_API_BASE = "https://api.genius.com";

interface GeniusSearchHit {
  result: {
    id: number;
    title: string;
    title_with_featured: string;
    url: string;
    path: string;
    primary_artist: {
      id: number;
      name: string;
      image_url: string;
    };
    song_art_image_url: string;
    song_art_image_thumbnail_url: string;
  };
}

interface GeniusSearchResponse {
  response: {
    hits: GeniusSearchHit[];
  };
}

interface GeniusSongResponse {
  response: {
    song: {
      id: number;
      title: string;
      title_with_featured: string;
      url: string;
      path: string;
      description: {
        plain?: string;
      };
      primary_artist: {
        id: number;
        name: string;
        image_url: string;
      };
      album?: {
        id: number;
        name: string;
        cover_art_url: string;
      };
      release_date_for_display: string | null;
      song_art_image_url: string;
      embed_content?: string;
    };
  };
}

export interface GeniusSong {
  id: number;
  title: string;
  artist: string;
  artistImageUrl: string;
  url: string;
  albumName: string | null;
  albumArtUrl: string | null;
  releaseDate: string | null;
  songArtUrl: string;
  description: string | null;
}

export interface LyricsResult {
  song: GeniusSong;
  lyrics: string | null;
  lyricsUrl: string;
}

/**
 * Clean raw HTML lyrics content by removing tags and decoding entities
 */
function cleanLyricsHtml(html: string): string {
  return html
    // Remove div tags
    .replace(/<div[^>]*>/gi, "")
    .replace(/<\/div>/gi, "\n")
    // Convert <br> to newlines
    .replace(/<br\s*\/?>/gi, "\n")
    // Remove links but keep text
    .replace(/<a[^>]*>([\s\S]*?)<\/a>/gi, "$1")
    // Remove other tags but keep content
    .replace(/<[^>]+>/g, "")
    // Decode HTML entities
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    // Clean up excessive whitespace
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function getAccessToken(): string {
  const token = process.env.GENIUS_ACCESS_TOKEN;
  if (!token) {
    throw new Error("Missing GENIUS_ACCESS_TOKEN environment variable");
  }
  return token;
}

/**
 * Search for a song on Genius
 */
export async function searchSong(
  title: string,
  artist?: string
): Promise<GeniusSong | null> {
  const token = getAccessToken();

  // Build search query - include artist if provided for better results
  const query = artist ? `${title} ${artist}` : title;

  const params = new URLSearchParams({ q: query });
  const url = `${GENIUS_API_BASE}/search?${params}`;

  try {
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      console.error(`Genius search failed: ${response.status} ${response.statusText}`);
      return null;
    }

    const data: GeniusSearchResponse = await response.json();

    // Handle unexpected response structure
    if (!data?.response?.hits) {
      console.error("Unexpected Genius API response structure");
      return null;
    }

    const hits = data.response.hits;

    if (hits.length === 0) {
      console.log(`No Genius results for: ${query}`);
      return null;
    }

    // Get the first (best) result
    const hit = hits[0].result;

    return {
      id: hit.id,
      title: hit.title,
      artist: hit.primary_artist.name,
      artistImageUrl: hit.primary_artist.image_url,
      url: hit.url,
      albumName: null, // Not in search results
      albumArtUrl: null,
      releaseDate: null,
      songArtUrl: hit.song_art_image_url,
      description: null,
    };
  } catch (error) {
    console.error("Error searching Genius:", error);
    return null;
  }
}

/**
 * Get detailed song information by ID
 */
export async function getSongById(songId: number): Promise<GeniusSong | null> {
  const token = getAccessToken();

  const url = `${GENIUS_API_BASE}/songs/${songId}`;

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    console.error(`Genius song fetch failed: ${response.status} ${response.statusText}`);
    return null;
  }

  const data: GeniusSongResponse = await response.json();
  const song = data.response.song;

  return {
    id: song.id,
    title: song.title,
    artist: song.primary_artist.name,
    artistImageUrl: song.primary_artist.image_url,
    url: song.url,
    albumName: song.album?.name || null,
    albumArtUrl: song.album?.cover_art_url || null,
    releaseDate: song.release_date_for_display,
    songArtUrl: song.song_art_image_url,
    description: song.description?.plain || null,
  };
}

/**
 * Scrape lyrics from Genius webpage
 *
 * Note: Genius doesn't provide lyrics via API, so we need to scrape the page.
 * This function fetches the Genius song page and extracts lyrics from the HTML.
 */
export async function scrapeLyrics(geniusUrl: string): Promise<string | null> {
  try {
    const response = await fetch(geniusUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });

    if (!response.ok) {
      console.error(`Failed to fetch Genius page: ${response.status}`);
      return null;
    }

    const html = await response.text();

    // Genius uses data-lyrics-container attribute for lyrics
    // Try multiple extraction methods

    // Method 1: Extract from data-lyrics-container divs
    const lyricsContainerRegex = /<div[^>]*data-lyrics-container="true"[^>]*>([\s\S]*?)<\/div>/gi;
    let matches = html.match(lyricsContainerRegex);

    if (matches && matches.length > 0) {
      const rawLyrics = matches.join("\n");
      return cleanLyricsHtml(rawLyrics);
    }

    // Method 2: Try Lyrics__Container class (older pages)
    const lyricsClassRegex = /<div[^>]*class="[^"]*Lyrics__Container[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
    matches = html.match(lyricsClassRegex);

    if (matches && matches.length > 0) {
      const rawLyrics = matches.join("\n");
      return cleanLyricsHtml(rawLyrics);
    }

    console.log("Could not extract lyrics from page");
    return null;
  } catch (error) {
    console.error("Error scraping lyrics:", error);
    return null;
  }
}

/**
 * Search for a song and get its lyrics
 */
export async function getLyrics(
  title: string,
  artist?: string
): Promise<LyricsResult | null> {
  // First, search for the song
  const song = await searchSong(title, artist);

  if (!song) {
    return null;
  }

  // Get detailed song info
  const detailedSong = await getSongById(song.id);
  const finalSong = detailedSong || song;

  // Scrape lyrics from the Genius page
  const lyrics = await scrapeLyrics(finalSong.url);

  return {
    song: finalSong,
    lyrics,
    lyricsUrl: finalSong.url,
  };
}
