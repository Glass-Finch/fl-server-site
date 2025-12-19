/**
 * Spotify Web Playback SDK Wrapper
 *
 * Provides audio playback and real-time frequency analysis
 * for the Audio Queendom dashboard waveform visualization.
 *
 * Issue #11: Create Spotify Web Playback SDK wrapper
 * Issue #6: Waveform not audio-reactive
 */

declare global {
  interface Window {
    Spotify: typeof Spotify;
    onSpotifyWebPlaybackSDKReady: () => void;
  }
}

declare namespace Spotify {
  interface Player {
    connect(): Promise<boolean>;
    disconnect(): void;
    togglePlay(): Promise<void>;
    pause(): Promise<void>;
    resume(): Promise<void>;
    seek(positionMs: number): Promise<void>;
    getCurrentState(): Promise<PlaybackState | null>;
    setVolume(volume: number): Promise<void>;
    addListener(event: string, callback: (state: unknown) => void): void;
    removeListener(event: string, callback?: (state: unknown) => void): void;
  }

  interface PlaybackState {
    paused: boolean;
    position: number;
    duration: number;
    track_window: {
      current_track: {
        id: string;
        uri: string;
        name: string;
        artists: Array<{ name: string }>;
        album: { name: string; images: Array<{ url: string }> };
      };
    };
  }

  interface PlayerOptions {
    name: string;
    getOAuthToken: (callback: (token: string) => void) => void;
    volume?: number;
  }

  class Player {
    constructor(options: PlayerOptions);
  }
}

export interface SpotifyPlayerState {
  isReady: boolean;
  isPlaying: boolean;
  deviceId: string | null;
  currentTrack: {
    id: string;
    name: string;
    artist: string;
    albumArt: string;
  } | null;
  position: number;
  duration: number;
  error: string | null;
}

export interface SpotifyPlayerController {
  connect: () => Promise<boolean>;
  disconnect: () => void;
  togglePlay: () => Promise<void>;
  getAnalyserNode: () => AnalyserNode | null;
  getAudioContext: () => AudioContext | null;
  getState: () => SpotifyPlayerState;
}

// Load the Spotify SDK script
function loadSpotifySDK(): Promise<void> {
  return new Promise((resolve, reject) => {
    // Check if already loaded
    if (window.Spotify) {
      resolve();
      return;
    }

    // Check if script is already being loaded
    const existingScript = document.querySelector(
      'script[src="https://sdk.scdn.co/spotify-player.js"]'
    );
    if (existingScript) {
      window.onSpotifyWebPlaybackSDKReady = () => resolve();
      return;
    }

    const script = document.createElement("script");
    script.src = "https://sdk.scdn.co/spotify-player.js";
    script.async = true;

    window.onSpotifyWebPlaybackSDKReady = () => {
      resolve();
    };

    script.onerror = () => {
      reject(new Error("Failed to load Spotify SDK"));
    };

    document.body.appendChild(script);

    // Timeout after 10 seconds
    /* v8 ignore start -- @preserve Timeout callback hard to test in unit tests */
    setTimeout(() => {
      if (!window.Spotify) {
        reject(new Error("Spotify SDK load timeout"));
      }
    }, 10000);
    /* v8 ignore stop */
  });
}

// Fetch fresh access token from our API
async function fetchAccessToken(): Promise<string> {
  const response = await fetch("/api/spotify-token");
  if (!response.ok) {
    throw new Error("Failed to fetch Spotify access token");
  }
  const data = await response.json();
  return data.access_token;
}

/**
 * Initialize the Spotify Web Playback SDK with audio analysis capabilities.
 *
 * @param onStateChange - Callback when player state changes
 * @param onError - Callback when an error occurs
 * @returns SpotifyPlayerController or null if initialization fails
 */
export async function initSpotifyPlayer(
  onStateChange?: (state: SpotifyPlayerState) => void,
  onError?: (error: Error) => void
): Promise<SpotifyPlayerController | null> {
  // Internal state
  let state: SpotifyPlayerState = {
    isReady: false,
    isPlaying: false,
    deviceId: null,
    currentTrack: null,
    position: 0,
    duration: 0,
    error: null,
  };

  let player: Spotify.Player | null = null;
  let audioContext: AudioContext | null = null;
  let analyserNode: AnalyserNode | null = null;
  let mediaElementSource: MediaElementAudioSourceNode | null = null;

  const updateState = (updates: Partial<SpotifyPlayerState>) => {
    state = { ...state, ...updates };
    onStateChange?.(state);
  };

  try {
    // Load the SDK
    await loadSpotifySDK();

    // Get initial access token
    const accessToken = await fetchAccessToken();

    // Create the player
    player = new window.Spotify.Player({
      name: "AUDIO_QUEENDOM",
      getOAuthToken: async (callback) => {
        try {
          const token = await fetchAccessToken();
          callback(token);
        } catch (err) {
          console.error("Failed to refresh token:", err);
          updateState({ error: "Token refresh failed" });
          /* v8 ignore next -- @preserve Defensive: non-Error exceptions rare in practice */
          onError?.(err instanceof Error ? err : new Error(String(err)));
        }
      },
      volume: 0.5,
    });

    // Set up event listeners
    player.addListener("ready", (state: unknown) => {
      const { device_id } = state as { device_id: string };
      console.log("Spotify player ready with device ID:", device_id);
      updateState({ isReady: true, deviceId: device_id, error: null });

      // Initialize Web Audio API for visualization
      try {
        audioContext = new AudioContext();
        analyserNode = audioContext.createAnalyser();
        analyserNode.fftSize = 256;
        analyserNode.smoothingTimeConstant = 0.8;

        // Note: Due to browser security restrictions, we cannot directly
        // access the audio stream from the Spotify SDK. The SDK plays audio
        // through its own pipeline. For real audio visualization, we would
        // need to use the device's audio output capture (not available in
        // standard web APIs) or fall back to audio features data from Spotify.
        //
        // The analyserNode is set up for future use if audio capture becomes
        // available, or for use with fallback audio simulation.

        console.log("Audio context initialized for analysis");
      } catch (err) {
        console.warn("Failed to initialize audio context:", err);
      }
    });

    player.addListener("not_ready", (state: unknown) => {
      const { device_id } = state as { device_id: string };
      console.log("Spotify player not ready:", device_id);
      updateState({ isReady: false, deviceId: null });
    });

    player.addListener("player_state_changed", (state: unknown) => {
      const playerState = state as Spotify.PlaybackState | null;
      if (!playerState) {
        updateState({
          isPlaying: false,
          currentTrack: null,
          position: 0,
          duration: 0,
        });
        return;
      }

      const track = playerState.track_window.current_track;
      updateState({
        isPlaying: !playerState.paused,
        currentTrack: track
          ? {
              id: track.id,
              name: track.name,
              artist: track.artists.map((a) => a.name).join(", "),
              albumArt: track.album.images[0]?.url || "",
            }
          : null,
        position: playerState.position,
        duration: playerState.duration,
      });
    });

    player.addListener("initialization_error", (state: unknown) => {
      const { message } = state as { message: string };
      console.error("Spotify initialization error:", message);
      updateState({ error: message });
      onError?.(new Error(message));
    });

    player.addListener("authentication_error", (state: unknown) => {
      const { message } = state as { message: string };
      console.error("Spotify authentication error:", message);
      updateState({ error: message });
      onError?.(new Error(message));
    });

    player.addListener("account_error", (state: unknown) => {
      const { message } = state as { message: string };
      console.error("Spotify account error:", message);
      updateState({ error: "Premium account required" });
      onError?.(new Error(message));
    });

    player.addListener("playback_error", (state: unknown) => {
      const { message } = state as { message: string };
      console.error("Spotify playback error:", message);
      updateState({ error: message });
      onError?.(new Error(message));
    });

    // Return the controller
    return {
      connect: async () => {
        if (!player) return false;
        const success = await player.connect();
        if (!success) {
          updateState({ error: "Failed to connect to Spotify" });
        }
        return success;
      },

      disconnect: () => {
        player?.disconnect();
        audioContext?.close();
        player = null;
        audioContext = null;
        analyserNode = null;
        mediaElementSource = null;
        updateState({
          isReady: false,
          isPlaying: false,
          deviceId: null,
          currentTrack: null,
        });
      },

      togglePlay: async () => {
        // Defensive check for TypeScript - player is always set before controller is returned
        if (!player) {
          throw new Error("Player not initialized");
        }
        try {
          await player.togglePlay();
        } catch (err) {
          console.error("Toggle play failed:", err);
          throw err;
        }
      },

      getAnalyserNode: () => analyserNode,

      getAudioContext: () => audioContext,

      getState: () => state,
    };
  } catch (err) {
    console.error("Failed to initialize Spotify player:", err);
    /* v8 ignore next -- @preserve Defensive: non-Error exceptions rare in practice */
    onError?.(err instanceof Error ? err : new Error(String(err)));
    return null;
  }
}

/**
 * Check if the Spotify Web Playback SDK is supported in this browser.
 */
export function isSpotifySDKSupported(): boolean {
  // SDK requires modern browser features
  return (
    typeof window !== "undefined" &&
    typeof AudioContext !== "undefined" &&
    typeof fetch !== "undefined" &&
    typeof Promise !== "undefined"
  );
}
