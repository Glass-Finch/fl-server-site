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
 * Normalize string for comparison - lowercase, remove special chars
 */
function normalizeForComparison(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^\w\s]/g, "") // Remove special chars
    .replace(/\s+/g, " ")     // Normalize whitespace
    .trim();
}

/**
 * Check if two strings are similar (one contains the other or vice versa)
 */
function stringsMatch(a: string, b: string): boolean {
  const normA = normalizeForComparison(a);
  const normB = normalizeForComparison(b);

  // Exact match
  if (normA === normB) return true;

  // One contains the other
  if (normA.includes(normB) || normB.includes(normA)) return true;

  // Check if any word from a is in b (for artist matching)
  const wordsA = normA.split(" ").filter(w => w.length > 2);
  const wordsB = normB.split(" ").filter(w => w.length > 2);

  for (const word of wordsA) {
    if (wordsB.some(w => w.includes(word) || word.includes(w))) {
      return true;
    }
  }

  return false;
}

/**
 * Score a search result based on how well it matches the query
 */
function scoreResult(
  result: GeniusSearchHit["result"],
  title: string,
  artist?: string
): number {
  let score = 0;
  const resultTitle = normalizeForComparison(result.title);
  const resultArtist = normalizeForComparison(result.primary_artist.name);
  const searchTitle = normalizeForComparison(title);

  // Title matching (0-50 points)
  if (resultTitle === searchTitle) {
    score += 50;
  } else if (resultTitle.includes(searchTitle) || searchTitle.includes(resultTitle)) {
    score += 30;
  } else if (stringsMatch(result.title, title)) {
    score += 15;
  }

  // Artist matching (0-50 points) - CRITICAL for correct results
  if (artist) {
    const searchArtist = normalizeForComparison(artist);

    if (resultArtist === searchArtist) {
      score += 50;
    } else if (resultArtist.includes(searchArtist) || searchArtist.includes(resultArtist)) {
      score += 40;
    } else if (stringsMatch(result.primary_artist.name, artist)) {
      score += 25;
    }
    // If artist provided but no match at all, penalize heavily
    if (!stringsMatch(result.primary_artist.name, artist)) {
      score -= 30;
    }
  }

  return score;
}

/**
 * Search for a song on Genius
 *
 * Improved matching: scores all results and picks the best match
 * based on both title AND artist similarity.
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

    // Score all results and find best match
    let bestHit = hits[0].result;
    let bestScore = scoreResult(bestHit, title, artist);

    for (let i = 1; i < Math.min(hits.length, 10); i++) {
      const hit = hits[i].result;
      const score = scoreResult(hit, title, artist);

      if (score > bestScore) {
        bestScore = score;
        bestHit = hit;
      }
    }

    // If best score is negative, the match is too poor - return null
    if (bestScore < 0) {
      console.log(`No good match for "${title}" by "${artist}" (best score: ${bestScore})`);
      return null;
    }

    return {
      id: bestHit.id,
      title: bestHit.title,
      artist: bestHit.primary_artist.name,
      artistImageUrl: bestHit.primary_artist.image_url,
      url: bestHit.url,
      albumName: null, // Not in search results
      albumArtUrl: null,
      releaseDate: null,
      songArtUrl: bestHit.song_art_image_url,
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
 * Extract content from a div by properly handling nested divs.
 * The regex approach fails because ([\s\S]*?) stops at the first </div>.
 * This function counts div depth to find the matching closing tag.
 */
function extractDivContent(html: string, startIndex: number): string {
  let depth = 1;
  let currentIndex = startIndex;

  while (depth > 0 && currentIndex < html.length) {
    // Find next opening or closing div tag
    const nextOpenMatch = html.slice(currentIndex).match(/<div[\s>]/i);
    const nextCloseIndex = html.indexOf("</div>", currentIndex);

    const nextOpenIndex = nextOpenMatch
      ? currentIndex + (nextOpenMatch.index ?? Infinity)
      : Infinity;

    if (nextCloseIndex === -1) {
      // No more closing tags, return what we have
      break;
    }

    if (nextOpenIndex < nextCloseIndex) {
      // Found an opening div before closing
      depth++;
      currentIndex = nextOpenIndex + 4; // Move past "<div"
    } else {
      // Found closing div
      depth--;
      if (depth === 0) {
        // This is our matching closing tag
        return html.slice(startIndex, nextCloseIndex);
      }
      currentIndex = nextCloseIndex + 6; // Move past "</div>"
    }
  }

  // Return whatever we found if we couldn't find matching close
  return html.slice(startIndex, currentIndex);
}

/**
 * Scrape lyrics from Genius webpage
 *
 * Note: Genius doesn't provide lyrics via API, so we need to scrape the page.
 * This function fetches the Genius song page and extracts lyrics from the HTML.
 *
 * Fixed: Now properly handles nested divs inside lyrics containers.
 * The previous regex ([\s\S]*?) would stop at the first </div>, missing nested content.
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

    // Method 1: Extract from data-lyrics-container divs (modern Genius pages)
    // Find all opening tags and extract content using depth-counting
    const containerRegex = /<div[^>]*data-lyrics-container="true"[^>]*>/gi;
    let allLyrics = "";
    let match;

    while ((match = containerRegex.exec(html)) !== null) {
      const contentStart = match.index + match[0].length;
      const content = extractDivContent(html, contentStart);
      if (content) {
        allLyrics += content + "\n";
      }
    }

    if (allLyrics) {
      return cleanLyricsHtml(allLyrics);
    }

    // Method 2: Try Lyrics__Container class (older Genius pages)
    const classRegex = /<div[^>]*class="[^"]*Lyrics__Container[^"]*"[^>]*>/gi;

    while ((match = classRegex.exec(html)) !== null) {
      const contentStart = match.index + match[0].length;
      const content = extractDivContent(html, contentStart);
      if (content) {
        allLyrics += content + "\n";
      }
    }

    if (allLyrics) {
      return cleanLyricsHtml(allLyrics);
    }

    // Method 3: Try song-body div (some pages)
    const songBodyMatch = html.match(/<div[^>]*class="[^"]*song_body[^"]*"[^>]*>/i);
    if (songBodyMatch && songBodyMatch.index !== undefined) {
      const contentStart = songBodyMatch.index + songBodyMatch[0].length;
      const content = extractDivContent(html, contentStart);
      if (content) {
        return cleanLyricsHtml(content);
      }
    }

    console.log("Could not extract lyrics from page - no matching containers found");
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
