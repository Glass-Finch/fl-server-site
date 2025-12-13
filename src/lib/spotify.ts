/**
 * Spotify Web API Client
 *
 * Required env vars:
 * - SPOTIFY_CLIENT_ID
 * - SPOTIFY_CLIENT_SECRET
 * - SPOTIFY_REFRESH_TOKEN
 * - SPOTIFY_PLAYLIST_ID
 */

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
 * Refresh the Spotify access token using the stored refresh token
 */
async function refreshAccessToken(): Promise<string> {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  const refreshToken = process.env.SPOTIFY_REFRESH_TOKEN;

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      "Missing Spotify credentials: SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, or SPOTIFY_REFRESH_TOKEN"
    );
  }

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

/**
 * Make an authenticated request to the Spotify API
 */
async function spotifyFetch<T>(endpoint: string): Promise<T> {
  const token = await getAccessToken();
  const url = endpoint.startsWith("http") ? endpoint : `${SPOTIFY_API_BASE}${endpoint}`;

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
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

  return spotifyFetch<PlaylistResponse>(`/playlists/${id}?fields=snapshot_id,tracks(items(added_at,track(id,name,artists(name),album(name),external_urls)),total,next)`);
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
  const firstResponse = await spotifyFetch<PlaylistResponse>(
    `/playlists/${id}?fields=snapshot_id,tracks(items(added_at,track(id,name,artists(name),album(name),external_urls)),next)`
  );

  const snapshotId = firstResponse.snapshot_id;
  const tracks: PlaylistTrack[] = [...firstResponse.tracks.items];

  // Continue pagination if needed
  let nextUrl = firstResponse.tracks.next;
  while (nextUrl) {
    const response = await spotifyFetch<{ items: PlaylistTrack[]; next: string | null }>(nextUrl);
    tracks.push(...response.items);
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
 * Audio features for a track from Spotify
 * Used for fallback waveform animation when real audio isn't available
 *
 * Issue #14: Implement fallback audio animation
 */
export interface AudioFeatures {
  tempo: number; // BPM
  energy: number; // 0-1
  danceability: number; // 0-1
  valence: number; // 0-1 (musical positivity)
  acousticness: number; // 0-1
  instrumentalness: number; // 0-1
}

/**
 * Get audio features for a track (tempo, energy, etc.)
 * Returns null if track not found or API error
 *
 * @param trackId - Spotify track ID
 */
export async function getAudioFeatures(trackId: string): Promise<AudioFeatures | null> {
  try {
    const response = await spotifyFetch<{
      tempo: number;
      energy: number;
      danceability: number;
      valence: number;
      acousticness: number;
      instrumentalness: number;
    }>(`/audio-features/${trackId}`);

    return {
      tempo: response.tempo,
      energy: response.energy,
      danceability: response.danceability,
      valence: response.valence,
      acousticness: response.acousticness,
      instrumentalness: response.instrumentalness,
    };
  } catch (error) {
    console.error("Failed to get audio features:", error);
    return null;
  }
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
 * Get the currently playing track from the user's Spotify
 * Returns null if nothing is playing or on error
 *
 * Requires scope: user-read-currently-playing
 */
export async function getCurrentlyPlaying(): Promise<CurrentlyPlaying | null> {
  try {
    const token = await getAccessToken();
    const response = await fetch(`${SPOTIFY_API_BASE}/me/player/currently-playing`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    // 204 = nothing playing
    if (response.status === 204) {
      return null;
    }

    if (!response.ok) {
      console.error("getCurrentlyPlaying error:", response.status);
      return null;
    }

    const data = await response.json();

    if (!data?.item) {
      return null;
    }

    return {
      track: data.item as SpotifyTrack,
      isPlaying: data.is_playing,
      progressMs: data.progress_ms,
    };
  } catch (error) {
    console.error("Failed to get currently playing:", error);
    return null;
  }
}
