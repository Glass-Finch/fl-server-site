/**
 * ReccoBeats API Client
 *
 * Free alternative to Spotify's deprecated audio-features endpoint.
 * Accepts Spotify track IDs, resolves to ReccoBeats internal ID,
 * then fetches audio features. No authentication required.
 *
 * API Flow:
 * 1. GET /v1/track?ids=<spotify_id> → returns track with ReccoBeats internal ID
 * 2. GET /v1/track/<internal_id>/audio-features → returns audio features
 *
 * Issue #64: BPM-driven waveform animation
 * Issue #62: Replace broken Spotify audio-features API
 */

const RECCOBEATS_API = "https://api.reccobeats.com";

export interface AudioFeatures {
  tempo: number; // BPM
  energy: number; // 0-1
}

interface ReccoBeatsTrack {
  id: string; // ReccoBeats internal UUID
  trackTitle: string;
  href: string; // Spotify URL
}

interface ReccoBeatsTrackResponse {
  content: ReccoBeatsTrack[];
}

interface ReccoBeatsAudioFeatures {
  tempo?: number;
  energy?: number;
  danceability?: number;
  acousticness?: number;
  instrumentalness?: number;
  liveness?: number;
  loudness?: number;
  speechiness?: number;
  valence?: number;
}

// Default values when API fails or track not found
const DEFAULT_FEATURES: AudioFeatures = {
  tempo: 120,
  energy: 0.5,
};

// Client-side cache to avoid repeat fetches on track revisits
const cache = new Map<string, AudioFeatures>();

// Cache for Spotify ID → ReccoBeats ID lookups
const idCache = new Map<string, string>();

/**
 * Look up ReccoBeats internal ID from Spotify track ID.
 * Returns null if track not found.
 */
async function getReccoBeatsId(
  spotifyTrackId: string,
  signal?: AbortSignal
): Promise<string | null> {
  // Check ID cache first
  if (idCache.has(spotifyTrackId)) {
    return idCache.get(spotifyTrackId)!;
  }

  const response = await fetch(
    `${RECCOBEATS_API}/v1/track?ids=${spotifyTrackId}`,
    {
      headers: { Accept: "application/json" },
      signal,
    }
  );

  if (!response.ok) {
    return null;
  }

  const data: ReccoBeatsTrackResponse = await response.json();

  if (!data.content || data.content.length === 0) {
    return null;
  }

  const reccoId = data.content[0].id;
  idCache.set(spotifyTrackId, reccoId);
  return reccoId;
}

/**
 * Get audio features for a track from ReccoBeats API.
 * Always returns valid data - falls back to defaults on error.
 * Results are cached per trackId.
 *
 * @param spotifyTrackId - Spotify track ID (not URI)
 * @param signal - Optional AbortSignal for request cancellation
 */
export async function getAudioFeatures(
  spotifyTrackId: string,
  signal?: AbortSignal
): Promise<AudioFeatures> {
  if (!spotifyTrackId) {
    return DEFAULT_FEATURES;
  }

  // Check cache first
  if (cache.has(spotifyTrackId)) {
    return cache.get(spotifyTrackId)!;
  }

  try {
    // Step 1: Get ReccoBeats internal ID from Spotify track ID
    const reccoId = await getReccoBeatsId(spotifyTrackId, signal);

    if (!reccoId) {
      console.warn(`ReccoBeats: Track not found: ${spotifyTrackId}`);
      return DEFAULT_FEATURES;
    }

    // Step 2: Fetch audio features using ReccoBeats internal ID
    const response = await fetch(
      `${RECCOBEATS_API}/v1/track/${reccoId}/audio-features`,
      {
        headers: { Accept: "application/json" },
        signal,
      }
    );

    if (!response.ok) {
      console.warn(`ReccoBeats API error: ${response.status}`);
      return DEFAULT_FEATURES;
    }

    const data: ReccoBeatsAudioFeatures = await response.json();

    const features: AudioFeatures = {
      tempo: data.tempo ?? DEFAULT_FEATURES.tempo,
      energy: data.energy ?? DEFAULT_FEATURES.energy,
    };

    // Cache successful results
    cache.set(spotifyTrackId, features);

    return features;
  } catch (error) {
    // Don't log abort errors as warnings
    if (error instanceof Error && error.name === "AbortError") {
      return DEFAULT_FEATURES;
    }
    console.warn("ReccoBeats fetch error:", error);
    // Note: We intentionally DON'T cache error responses.
    // Tracks may be added to ReccoBeats later, so we retry on next request.
    return DEFAULT_FEATURES;
  }
}

/**
 * Clear all caches (useful for testing)
 */
export function clearCache(): void {
  cache.clear();
  idCache.clear();
}

/**
 * Clear only the features cache, keeping ID cache (useful for testing ID cache behavior)
 */
export function clearFeaturesCache(): void {
  cache.clear();
}
