/**
 * useSpotifyPlayer Hook
 *
 * React hook wrapping the Spotify Web Playback SDK.
 * Provides playback state, controls, and position interpolation for smooth lyrics sync.
 *
 * Issue #26.1: Spotify Player Hook + Component
 */

"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import {
  initSpotifyPlayer,
  isSpotifySDKSupported,
  type SpotifyPlayerState,
  type SpotifyPlayerController,
} from "@/lib/spotify-player";

export type RepeatMode = "off" | "context" | "track";

// Threshold for skipPrevious: if position > this, restart current track instead of going to previous
const SKIP_PREV_RESTART_THRESHOLD_MS = 3000;

/**
 * Get a random track index from playlist, excluding the current index.
 * Returns currentIndex if playlist has only one track.
 */
function getRandomTrackIndex(playlist: string[], excludeIndex: number): number {
  const availableIndices = playlist.map((_, i) => i).filter((i) => i !== excludeIndex);
  return availableIndices.length > 0
    ? availableIndices[Math.floor(Math.random() * availableIndices.length)]
    : excludeIndex;
}

export interface PlaybackState {
  isReady: boolean;
  isPlaying: boolean;
  isConnecting: boolean;
  position: number; // Interpolated position in ms
  duration: number;
  volume: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  currentTrack: {
    id: string;
    name: string;
    artists: string;
    albumName: string;
    albumArt: string;
  } | null;
  deviceId: string | null;
  error: string | null;
}

export interface PlayerControls {
  togglePlay: () => Promise<void>;
  seek: (positionMs: number) => Promise<void>;
  setVolume: (volume: number) => Promise<void>;
  skipNext: () => Promise<void>;
  skipPrevious: () => Promise<void>;
  transferPlayback: () => Promise<void>;
  playTrack: (trackId: string) => Promise<void>;
  setPlaylist: (trackIds: string[]) => void;
  toggleShuffle: () => Promise<void>;
  cycleRepeat: () => Promise<void>;
}

const DEFAULT_STATE: PlaybackState = {
  isReady: false,
  isPlaying: false,
  isConnecting: true,
  position: 0,
  duration: 0,
  volume: 0.5,
  shuffle: false,
  repeatMode: "off",
  currentTrack: null,
  deviceId: null,
  error: null,
};

// Token cache to reduce API calls (Issue #29)
const tokenCache = {
  token: null as string | null,
  expiresAt: 0,
};

// localStorage persistence for player settings (Issue #177)
export const PLAYER_SETTINGS_KEY = "audio-queendom-player-settings";

export interface PlayerSettings {
  shuffle: boolean;
  repeatMode: RepeatMode;
}

export function getStoredSettings(): PlayerSettings | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = localStorage.getItem(PLAYER_SETTINGS_KEY);
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}

export function saveSettings(settings: PlayerSettings): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PLAYER_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore localStorage errors (quota exceeded, private browsing, etc.)
  }
}

/**
 * Clear the token cache. Call this when API calls fail with 401.
 */
function clearTokenCache(): void {
  tokenCache.token = null;
  tokenCache.expiresAt = 0;
}

/**
 * Get cached token or fetch fresh one.
 * Tokens cached for 50 minutes (valid for 1 hour, 10 min buffer).
 * Clears cache on fetch failure to ensure fresh retry.
 */
async function getToken(): Promise<string> {
  if (tokenCache.token && Date.now() < tokenCache.expiresAt) {
    return tokenCache.token;
  }

  const res = await fetch("/api/spotify-token");
  if (!res.ok) {
    // Clear cache on error to force fresh fetch next time
    clearTokenCache();
    throw new Error(`Token fetch failed: ${res.status}`);
  }

  const { access_token } = await res.json();
  tokenCache.token = access_token;
  tokenCache.expiresAt = Date.now() + 50 * 60 * 1000; // 50 minutes
  return access_token;
}

/**
 * Make Spotify API call with automatic 401 retry.
 * If call returns 401, clears token cache and retries once with fresh token.
 */
async function spotifyApiFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const token = await getToken();
  const headers = {
    ...options.headers,
    Authorization: `Bearer ${token}`,
  };

  const response = await fetch(url, { ...options, headers });

  // On 401, clear cache and retry once with fresh token
  if (response.status === 401) {
    clearTokenCache();
    const freshToken = await getToken();
    return fetch(url, {
      ...options,
      headers: { ...options.headers, Authorization: `Bearer ${freshToken}` },
    });
  }

  return response;
}

/**
 * Hook to manage Spotify Web Playback SDK connection and state.
 *
 * Features:
 * - Auto-connects on mount
 * - Interpolates position for smooth 60fps lyrics sync
 * - Provides play/pause/seek/skip controls
 * - Handles error states gracefully
 */
export function useSpotifyPlayer(): {
  state: PlaybackState;
  controls: PlayerControls;
} {
  const [state, setState] = useState<PlaybackState>(DEFAULT_STATE);
  const controllerRef = useRef<SpotifyPlayerController | null>(null);

  // Position interpolation refs
  const lastKnownRef = useRef({ position: 0, timestamp: Date.now() });
  const animationRef = useRef<number | null>(null);

  // Playlist tracking for custom skip navigation (#170)
  const playlistRef = useRef<string[]>([]);
  const currentIndexRef = useRef<number>(-1);

  // Playback history for true "previous" with shuffle (stores track indices)
  const historyRef = useRef<number[]>([]);
  const historyPositionRef = useRef<number>(-1); // -1 means at current (not navigating history)

  // Debounce tracking to prevent rapid skip button presses
  const lastSkipTimeRef = useRef<number>(0);
  const SKIP_DEBOUNCE_MS = 300;

  // Update state with SDK callback
  const handleStateChange = useCallback((sdkState: SpotifyPlayerState) => {
    // Update last known position when SDK reports
    lastKnownRef.current = {
      position: sdkState.position,
      timestamp: Date.now(),
    };

    // Sync current playlist index when track changes (#170)
    if (sdkState.currentTrack) {
      const idx = playlistRef.current.indexOf(sdkState.currentTrack.id);
      if (idx !== -1) {
        currentIndexRef.current = idx;
      }
    }

    setState((prev) => ({
      ...prev,
      isReady: sdkState.isReady,
      isPlaying: sdkState.isPlaying,
      isConnecting: false,
      duration: sdkState.duration,
      currentTrack: sdkState.currentTrack
        ? {
            id: sdkState.currentTrack.id,
            name: sdkState.currentTrack.name,
            artists: sdkState.currentTrack.artist,
            albumName: "", // SDK doesn't expose album name in state
            albumArt: sdkState.currentTrack.albumArt,
          }
        : null,
      deviceId: sdkState.deviceId,
      error: sdkState.error,
    }));
  }, []);

  // Handle SDK errors
  const handleError = useCallback((error: Error) => {
    // Use warn instead of error - SDK errors are expected in headless browsers (CI)
    console.warn("Spotify player error:", error.message);
    setState((prev) => ({
      ...prev,
      isConnecting: false,
      error: error.message,
    }));
  }, []);

  // Position interpolation for smooth lyrics sync
  // Issue #30: Only run RAF loop when playing to prevent position jumps on resume
  useEffect(() => {
    // Don't start interpolation loop when paused - position stays frozen
    if (!state.isPlaying) {
      return;
    }

    const interpolate = () => {
      const elapsed = Date.now() - lastKnownRef.current.timestamp;
      const interpolatedPosition = Math.min(
        lastKnownRef.current.position + elapsed,
        state.duration
      );

      setState((prev) => ({
        ...prev,
        position: interpolatedPosition,
      }));

      animationRef.current = requestAnimationFrame(interpolate);
    };

    animationRef.current = requestAnimationFrame(interpolate);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [state.isPlaying, state.duration]);

  // Poll for shuffle/repeat state (#171)
  // SDK doesn't expose these, must use Web API
  useEffect(() => {
    if (!state.deviceId || !state.isReady) return;

    const pollPlayerState = async () => {
      try {
        const res = await spotifyApiFetch("https://api.spotify.com/v1/me/player");
        if (res.ok) {
          const data = await res.json();
          setState((prev) => ({
            ...prev,
            shuffle: data.shuffle_state ?? prev.shuffle,
            repeatMode: (data.repeat_state as RepeatMode) ?? prev.repeatMode,
          }));
        }
      } catch (err) {
        // Silently fail - shuffle/repeat state is non-critical
        console.debug("Player state poll failed:", err);
      }
    };

    // Initial fetch
    void pollPlayerState();

    // Poll every 5 seconds
    const interval = setInterval(() => void pollPlayerState(), 5000);
    return () => clearInterval(interval);
  }, [state.deviceId, state.isReady]);

  // Initialize SDK on mount
  useEffect(() => {
    if (!isSpotifySDKSupported()) {
      setState((prev) => ({
        ...prev,
        isConnecting: false,
        error: "Spotify SDK not supported in this browser",
      }));
      return;
    }

    let mounted = true;

    async function init() {
      try {
        const controller = await initSpotifyPlayer(handleStateChange, handleError);

        if (!mounted || !controller) {
          return;
        }

        controllerRef.current = controller;

        // Connect to Spotify
        const success = await controller.connect();
        if (!success) {
          setState((prev) => ({
            ...prev,
            isConnecting: false,
            error: "Failed to connect to Spotify",
          }));
        }
      } catch (err) {
        if (mounted) {
          setState((prev) => ({
            ...prev,
            isConnecting: false,
            error: err instanceof Error ? err.message : "Connection failed",
          }));
        }
      }
    }

    void init();

    return () => {
      mounted = false;
      controllerRef.current?.disconnect();
    };
  }, [handleStateChange, handleError]);

  // Load persisted settings from localStorage (Issue #177)
  useEffect(() => {
    const stored = getStoredSettings();
    if (stored) {
      setState((prev) => ({
        ...prev,
        shuffle: stored.shuffle,
        repeatMode: stored.repeatMode,
      }));
    }
  }, []); // Only run once on mount

  // Player controls
  const controls: PlayerControls = {
    togglePlay: async () => {
      if (!controllerRef.current) return;
      await controllerRef.current.togglePlay();
    },

    seek: async (positionMs: number) => {
      if (!state.deviceId) return;

      // Update local state immediately for responsive UI
      lastKnownRef.current = {
        position: positionMs,
        timestamp: Date.now(),
      };
      setState((prev) => ({ ...prev, position: positionMs }));

      // Use Spotify Web API to seek (SDK doesn't have seek method exposed)
      try {
        await spotifyApiFetch(
          `https://api.spotify.com/v1/me/player/seek?position_ms=${Math.floor(positionMs)}`,
          { method: "PUT" }
        );
      } catch (err) {
        console.error("Seek failed:", err);
      }
    },

    setVolume: async (volume: number) => {
      if (!state.deviceId) return;

      setState((prev) => ({ ...prev, volume }));

      try {
        await spotifyApiFetch(
          `https://api.spotify.com/v1/me/player/volume?volume_percent=${Math.floor(volume * 100)}`,
          { method: "PUT" }
        );
      } catch (err) {
        console.error("Volume change failed:", err);
      }
    },

    skipNext: async () => {
      if (!state.deviceId) {
        console.warn("Skip next: No device connected");
        return;
      }

      // Debounce rapid presses
      const now = Date.now();
      if (now - lastSkipTimeRef.current < SKIP_DEBOUNCE_MS) {
        return;
      }
      lastSkipTimeRef.current = now;

      const playlist = playlistRef.current;
      const currentIdx = currentIndexRef.current;

      // If no playlist context, fall back to Spotify API
      if (playlist.length === 0) {
        try {
          await spotifyApiFetch("https://api.spotify.com/v1/me/player/next", {
            method: "POST",
          });
        } catch (err) {
          console.error("Skip next failed:", err);
        }
        return;
      }

      // Custom playlist navigation (#170)
      let nextIndex: number;
      if (state.shuffle) {
        nextIndex = getRandomTrackIndex(playlist, currentIdx);
      } else {
        nextIndex = currentIdx + 1;
        if (nextIndex >= playlist.length) {
          // At end of playlist
          nextIndex = state.repeatMode !== "off" ? 0 : currentIdx;
        }
      }

      if (nextIndex !== currentIdx && playlist[nextIndex]) {
        // Add current track to history before moving forward
        if (currentIdx !== -1) {
          // If we were navigating back through history, truncate future
          if (historyPositionRef.current !== -1) {
            historyRef.current = historyRef.current.slice(0, historyPositionRef.current + 1);
          }
          historyRef.current.push(currentIdx);
          historyPositionRef.current = -1; // Reset to current
        }

        currentIndexRef.current = nextIndex;
        await controls.playTrack(playlist[nextIndex]);
      }
    },

    skipPrevious: async () => {
      if (!state.deviceId) {
        console.warn("Skip previous: No device connected");
        return;
      }

      // Debounce rapid presses
      const now = Date.now();
      if (now - lastSkipTimeRef.current < SKIP_DEBOUNCE_MS) {
        return;
      }
      lastSkipTimeRef.current = now;

      const playlist = playlistRef.current;
      const currentIdx = currentIndexRef.current;

      // If no playlist context, fall back to Spotify API
      if (playlist.length === 0) {
        try {
          await spotifyApiFetch("https://api.spotify.com/v1/me/player/previous", {
            method: "POST",
          });
        } catch (err) {
          console.error("Skip previous failed:", err);
        }
        return;
      }

      // If more than threshold into track, restart current track
      if (state.position > SKIP_PREV_RESTART_THRESHOLD_MS) {
        await controls.seek(0);
        return;
      }

      // Custom playlist navigation (#170)
      let prevIndex: number;

      if (state.shuffle) {
        // With shuffle: navigate back through playback history
        const history = historyRef.current;
        if (history.length > 0) {
          // If at current (not navigating history), start from end
          if (historyPositionRef.current === -1) {
            historyPositionRef.current = history.length - 1;
          } else if (historyPositionRef.current > 0) {
            // Go back one more in history
            historyPositionRef.current--;
          }
          prevIndex = history[historyPositionRef.current];
        } else {
          // No history, pick random
          prevIndex = getRandomTrackIndex(playlist, currentIdx);
        }
      } else {
        prevIndex = currentIdx - 1;
        if (prevIndex < 0) {
          // At start of playlist
          prevIndex = state.repeatMode !== "off" ? playlist.length - 1 : 0;
        }
      }

      if (prevIndex !== currentIdx && playlist[prevIndex]) {
        currentIndexRef.current = prevIndex;
        await controls.playTrack(playlist[prevIndex]);
      } else if (prevIndex === 0) {
        // At start without repeat, restart first track
        await controls.seek(0);
      }
    },

    transferPlayback: async () => {
      if (!state.deviceId) return;

      try {
        await spotifyApiFetch("https://api.spotify.com/v1/me/player", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            device_ids: [state.deviceId],
            play: true,
          }),
        });
      } catch (err) {
        console.error("Transfer playback failed:", err);
      }
    },

    playTrack: async (trackId: string) => {
      if (!state.deviceId) return;

      // Update current index if track is in playlist (#170)
      const idx = playlistRef.current.indexOf(trackId);
      if (idx !== -1) {
        currentIndexRef.current = idx;
      }

      try {
        await spotifyApiFetch(
          `https://api.spotify.com/v1/me/player/play?device_id=${state.deviceId}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              uris: [`spotify:track:${trackId}`],
            }),
          }
        );
      } catch (err) {
        console.error("Play track failed:", err);
      }
    },

    setPlaylist: (trackIds: string[]) => {
      playlistRef.current = trackIds;
      // If current track is in new playlist, update index
      if (state.currentTrack) {
        const idx = trackIds.indexOf(state.currentTrack.id);
        currentIndexRef.current = idx !== -1 ? idx : -1;
      }
    },

    toggleShuffle: async () => {
      if (!state.deviceId) return;

      const newState = !state.shuffle;
      // Optimistic update
      setState((prev) => ({ ...prev, shuffle: newState }));

      try {
        await spotifyApiFetch(`https://api.spotify.com/v1/me/player/shuffle?state=${newState}`, {
          method: "PUT",
        });
        // Persist to localStorage on success (Issue #177)
        saveSettings({ shuffle: newState, repeatMode: state.repeatMode });
      } catch (err) {
        // Revert on failure
        setState((prev) => ({ ...prev, shuffle: !newState }));
        console.error("Toggle shuffle failed:", err);
      }
    },

    cycleRepeat: async () => {
      if (!state.deviceId) return;

      const modes: RepeatMode[] = ["off", "context", "track"];
      const currentIdx = modes.indexOf(state.repeatMode);
      const nextMode = modes[(currentIdx + 1) % 3];

      // Optimistic update
      setState((prev) => ({ ...prev, repeatMode: nextMode }));

      try {
        await spotifyApiFetch(`https://api.spotify.com/v1/me/player/repeat?state=${nextMode}`, {
          method: "PUT",
        });
        // Persist to localStorage on success (Issue #177)
        saveSettings({ shuffle: state.shuffle, repeatMode: nextMode });
      } catch (err) {
        // Revert on failure
        setState((prev) => ({ ...prev, repeatMode: modes[currentIdx] }));
        console.error("Cycle repeat failed:", err);
      }
    },
  };

  return { state, controls };
}
