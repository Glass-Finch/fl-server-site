/**
 * Spotify Web API Client
 *
 * Required env vars:
 * - SPOTIFY_CLIENT_ID
 * - SPOTIFY_CLIENT_SECRET
 * - SPOTIFY_REFRESH_TOKEN (only for initial setup, then stored in Supabase)
 * - SPOTIFY_PLAYLIST_ID
 *
 * Token storage (Issue #81):
 * - Tokens are stored in Supabase for automatic rotation
 * - When Spotify returns a new refresh_token, it's saved automatically
 * - Falls back to env var for initial setup or if DB unavailable
 */

import { getSpotifyTokens, saveSpotifyTokens } from "./supabase";

const SPOTIFY_TOKEN_URL = "https://accounts.spotify.com/api/token";
const SPOTIFY_API_BASE = "https://api.spotify.com/v1";

// Cache access token in memory (refreshed when expired)
let cachedAccessToken: string | null = null;
let tokenExpiresAt: number = 0;

export interface SpotifyTrack {
  id: string;
  name: string;
  artists: Array<{ name: string }>;
  album: { name: string };
  external_urls: { spotify: string };
}

export interface PlaylistTrack {
  added_at: string;
  track: SpotifyTrack | null; // Can be null for local files
}

export interface PlaylistResponse {
  snapshot_id: string;
  tracks: {
    items: PlaylistTrack[];
    total: number;
    next: string | null;
  };
}

/**
 * Spotify's February 2026 Web API change renamed a playlist's `tracks` to `items`
 * and each entry's `track` to `item`. These accept either shape.
 */
interface RawPlaylistEntry {
  added_at: string;
  track?: SpotifyTrack | null;
  item?: SpotifyTrack | null;
}

interface RawPlaylistPage {
  items: RawPlaylistEntry[];
  total?: number;
  next: string | null;
}

interface RawPlaylistResponse {
  snapshot_id: string;
  tracks?: RawPlaylistPage;
  items?: RawPlaylistPage;
}

export const PLAYLIST_CONTENTS_WITHHELD =
  "Spotify returned this playlist without its songs. Since February 2026 it only shares the songs of a playlist with the account that owns it or collaborates on it. Reconnect with that account, or add the connected account as a collaborator.";

function toPlaylistTracks(entries: RawPlaylistEntry[]): PlaylistTrack[] {
  return entries.map((entry) => ({
    added_at: entry.added_at,
    track: entry.track ?? entry.item ?? null,
  }));
}

function readPlaylistPage(raw: RawPlaylistResponse): RawPlaylistPage {
  const page = raw.tracks ?? raw.items;
  if (!page || !Array.isArray(page.items)) {
    throw new Error(PLAYLIST_CONTENTS_WITHHELD);
  }
  return page;
}

/**
 * Get the refresh token from Supabase or fall back to env var
 * Local function - intentionally not DRY for testability
 */
async function getRefreshToken(): Promise<string> {
  // Try Supabase first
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
    throw new Error("No refresh token available in Supabase or SPOTIFY_REFRESH_TOKEN env var");
  }
  return envToken;
}

/**
 * Refresh the Spotify access token using the stored refresh token
 * Automatically saves new refresh tokens when Spotify rotates them (Issue #81)
 */
async function refreshAccessToken(): Promise<string> {
  // Trim env vars to prevent whitespace issues
  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim();
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    throw new Error("Missing Spotify credentials: SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET");
  }

  const refreshToken = await getRefreshToken();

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
    throw new Error(`Failed to refresh Spotify token: ${response.status} ${error}`);
  }

  const data = await response.json();
  cachedAccessToken = data.access_token;
  // Token expires in data.expires_in seconds, cache until 60s before expiry
  tokenExpiresAt = Date.now() + (data.expires_in - 60) * 1000;

  // Save tokens to Supabase (handles token rotation - Issue #81)
  // If Spotify returns a new refresh_token, save it; otherwise keep the current one
  const newRefreshToken = data.refresh_token || refreshToken;
  try {
    await saveSpotifyTokens({
      access_token: data.access_token,
      refresh_token: newRefreshToken,
      token_expires_at: new Date(tokenExpiresAt).toISOString(),
    });
    if (data.refresh_token) {
      console.log("Spotify returned new refresh token - saved to Supabase");
    }
  } catch (err) {
    // Don't fail the request if we can't save to Supabase
    console.error("Failed to save tokens to Supabase:", err);
  }

  return data.access_token;
}

/**
 * Get a valid access token, refreshing if necessary
 */
async function getAccessToken(): Promise<string> {
  if (cachedAccessToken && Date.now() < tokenExpiresAt) {
    return cachedAccessToken;
  }
  return refreshAccessToken();
}

interface SpotifyFetchOptions {
  allow204?: boolean;
}

/**
 * Make an authenticated request to the Spotify API
 * On 401, clears cached token and retries once (Issue #81)
 */
async function spotifyFetch<T>(
  endpoint: string,
  retried = false,
  options?: SpotifyFetchOptions
): Promise<T | null> {
  const token = await getAccessToken();
  const url = endpoint.startsWith("http") ? endpoint : `${SPOTIFY_API_BASE}${endpoint}`;

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  // Handle 204 No Content (e.g., nothing playing)
  if (response.status === 204 && options?.allow204) {
    return null;
  }

  if (!response.ok) {
    // On 401, clear cache and retry once (Issue #81 requirement)
    if (response.status === 401 && !retried) {
      console.warn("Spotify 401 - clearing token cache and retrying...");
      cachedAccessToken = null;
      tokenExpiresAt = 0;
      return spotifyFetch<T>(endpoint, true, options);
    }
    const error = await response.text();
    throw new Error(`Spotify API error: ${response.status} ${error}`);
  }

  return response.json();
}

/**
 * Get playlist details including snapshot_id
 */
export async function getPlaylist(playlistId?: string): Promise<PlaylistResponse> {
  const id = playlistId || process.env.SPOTIFY_PLAYLIST_ID;
  if (!id) {
    throw new Error("Missing SPOTIFY_PLAYLIST_ID");
  }

  // spotifyFetch returns T | null, but without allow204, null is never returned
  const result = await spotifyFetch<RawPlaylistResponse>(`/playlists/${id}`);
  if (!result) {
    throw new Error("Unexpected null response from Spotify API");
  }
  const page = readPlaylistPage(result);
  return {
    snapshot_id: result.snapshot_id,
    tracks: {
      items: toPlaylistTracks(page.items),
      total: page.total ?? page.items.length,
      next: page.next,
    },
  };
}

/**
 * Get all tracks from a playlist (handles pagination)
 * Returns tracks sorted by added_at descending (most recent first)
 */
export async function getAllPlaylistTracks(playlistId?: string): Promise<PlaylistTrack[]> {
  const result = await getAllPlaylistTracksWithSnapshot(playlistId);
  return result.tracks;
}

/**
 * Get all tracks AND snapshot_id from a playlist in one efficient operation.
 * First call gets snapshot_id + first page, subsequent calls only get tracks.
 * Returns tracks sorted by added_at descending (most recent first)
 */
export async function getAllPlaylistTracksWithSnapshot(playlistId?: string): Promise<{
  tracks: PlaylistTrack[];
  snapshotId: string;
}> {
  const id = playlistId || process.env.SPOTIFY_PLAYLIST_ID;
  if (!id) {
    throw new Error("Missing SPOTIFY_PLAYLIST_ID");
  }

  // First call: get snapshot_id AND first batch of tracks
  // No `fields` filter: it would have to name either the old or the new keys.
  const firstResponse = await spotifyFetch<RawPlaylistResponse>(`/playlists/${id}`);
  if (!firstResponse) {
    throw new Error("Unexpected null response from Spotify API");
  }

  const firstPage = readPlaylistPage(firstResponse);
  const snapshotId = firstResponse.snapshot_id;
  const tracks: PlaylistTrack[] = toPlaylistTracks(firstPage.items);

  // Continue pagination if needed
  let nextUrl = firstPage.next;
  while (nextUrl) {
    // Strip fields/locale params - they're for playlist endpoint, not tracks endpoint
    // Spotify includes them in the next URL but they cause empty response on /tracks
    const url = new URL(nextUrl);
    url.searchParams.delete("fields");
    url.searchParams.delete("locale");
    const cleanUrl = url.toString();

    const response = await spotifyFetch<RawPlaylistPage>(cleanUrl);
    if (!response) {
      throw new Error("Unexpected null response during pagination");
    }
    // Validate pagination response structure
    if (!Array.isArray(response.items)) {
      throw new Error(
        `Invalid Spotify pagination response: missing items array. Response: ${JSON.stringify(response).slice(0, 200)}`
      );
    }
    tracks.push(...toPlaylistTracks(response.items));
    nextUrl = response.next;
  }

  // Sort by added_at descending (most recent first)
  tracks.sort((a, b) => {
    const dateA = new Date(a.added_at).getTime();
    const dateB = new Date(b.added_at).getTime();
    return dateB - dateA;
  });

  return { tracks, snapshotId };
}

/**
 * Get the current snapshot_id of a playlist
 * Useful for checking if playlist has changed without fetching all tracks
 */
export async function getPlaylistSnapshotId(playlistId?: string): Promise<string> {
  const id = playlistId || process.env.SPOTIFY_PLAYLIST_ID;
  if (!id) {
    throw new Error("Missing SPOTIFY_PLAYLIST_ID");
  }

  const response = await spotifyFetch<{ snapshot_id: string }>(
    `/playlists/${id}?fields=snapshot_id`
  );
  if (!response) {
    throw new Error("Unexpected null response from Spotify API");
  }
  return response.snapshot_id;
}

/**
 * Get the configured playlist ID
 */
export function getPlaylistId(): string {
  const id = process.env.SPOTIFY_PLAYLIST_ID;
  if (!id) {
    throw new Error("Missing SPOTIFY_PLAYLIST_ID");
  }
  return id;
}

/**
 * Currently playing track info
 */
export interface CurrentlyPlaying {
  track: SpotifyTrack;
  isPlaying: boolean;
  progressMs: number;
}

/**
 * Spotify currently playing response shape
 */
interface CurrentlyPlayingResponse {
  item: SpotifyTrack | null;
  is_playing: boolean;
  progress_ms: number;
}

/**
 * Get the currently playing track from the user's Spotify
 * Returns null if nothing is playing or on error
 * Uses spotifyFetch for 401 retry consistency (Issue #81)
 *
 * Requires scope: user-read-currently-playing
 */
export async function getCurrentlyPlaying(): Promise<CurrentlyPlaying | null> {
  try {
    const data = await spotifyFetch<CurrentlyPlayingResponse>(
      "/me/player/currently-playing",
      false,
      { allow204: true }
    );

    if (!data?.item) {
      return null;
    }

    return {
      track: data.item,
      isPlaying: data.is_playing,
      progressMs: data.progress_ms,
    };
  } catch (error) {
    console.error("Failed to get currently playing:", error);
    return null;
  }
}

/**
 * Playlist cover image shape from Spotify API
 */
interface PlaylistImage {
  url: string;
  height: number | null;
  width: number | null;
}

/**
 * Get playlist name and cover in one call
 * Fetches both in parallel for efficiency
 *
 * Note: Cover image URLs are temporary and expire in < 1 day, so fetch on page load
 * API docs: https://developer.spotify.com/documentation/web-api/reference/get-playlist-cover
 */
export async function getPlaylistInfo(playlistId?: string): Promise<{
  name: string;
  cover: string | null;
} | null> {
  const id = playlistId || process.env.SPOTIFY_PLAYLIST_ID;
  if (!id) {
    return null;
  }

  try {
    const [playlist, images] = await Promise.all([
      spotifyFetch<{ name: string }>(`/playlists/${id}?fields=name`),
      spotifyFetch<PlaylistImage[]>(`/playlists/${id}/images`),
    ]);

    return {
      name: playlist?.name || "Playlist",
      cover: images?.[0]?.url || null,
    };
  } catch (error) {
    console.error("Failed to get playlist info:", error);
    return null;
  }
}
