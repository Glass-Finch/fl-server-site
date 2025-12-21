/**
 * @vitest-environment jsdom
 *
 * Spotify Player SDK wrapper tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { isSpotifySDKSupported, initSpotifyPlayer } from "./spotify-player";

// Mock fetch
const mockFetch = vi.fn();
global.fetch = mockFetch;

// Mock AudioContext
class MockAudioContext {
  createAnalyser() {
    return {
      fftSize: 256,
      smoothingTimeConstant: 0.8,
    };
  }
  close() {}
}
global.AudioContext = MockAudioContext as unknown as typeof AudioContext;

// ============================================================================
// MOCK FACTORIES - DRY: Shared mock creation utilities
// ============================================================================

type ListenerMap = Record<string, ((state: unknown) => void)[]>;

interface MockPlayerInstanceOptions {
  connect?: ReturnType<typeof vi.fn>;
  disconnect?: ReturnType<typeof vi.fn>;
  togglePlay?: ReturnType<typeof vi.fn>;
  pause?: ReturnType<typeof vi.fn>;
  resume?: ReturnType<typeof vi.fn>;
  seek?: ReturnType<typeof vi.fn>;
  getCurrentState?: ReturnType<typeof vi.fn>;
  setVolume?: ReturnType<typeof vi.fn>;
  addListener?: ReturnType<typeof vi.fn>;
  removeListener?: ReturnType<typeof vi.fn>;
  listeners?: ListenerMap;
}

/**
 * Creates a mock Spotify player instance with sensible defaults.
 * Pass a listeners object to capture event registrations.
 */
function createMockPlayerInstance(options: MockPlayerInstanceOptions = {}) {
  const listeners = options.listeners ?? {};
  return {
    connect: options.connect ?? vi.fn().mockResolvedValue(true),
    disconnect: options.disconnect ?? vi.fn(),
    togglePlay: options.togglePlay ?? vi.fn().mockResolvedValue(undefined),
    pause: options.pause ?? vi.fn(),
    resume: options.resume ?? vi.fn(),
    seek: options.seek ?? vi.fn(),
    getCurrentState: options.getCurrentState ?? vi.fn(),
    setVolume: options.setVolume ?? vi.fn(),
    addListener:
      options.addListener ??
      vi.fn((event: string, callback: (state: unknown) => void) => {
        if (!listeners[event]) listeners[event] = [];
        listeners[event].push(callback);
      }),
    removeListener: options.removeListener ?? vi.fn(),
  };
}

/**
 * Creates a MockSpotifyPlayer class that returns the given mock instance.
 * Optionally captures constructor options for verification.
 */
function createMockSpotifyPlayerClass(mockInstance: ReturnType<typeof createMockPlayerInstance>) {
  return class MockSpotifyPlayer {
    static lastOptions: { name?: string; getOAuthToken?: unknown; volume?: number } = {};
    constructor(options: { name?: string; getOAuthToken?: unknown; volume?: number } = {}) {
      MockSpotifyPlayer.lastOptions = options;
      return mockInstance;
    }
  };
}

/**
 * Sets up window.Spotify with the given mock player class.
 */
function setupSpotifySDK(MockPlayerClass: ReturnType<typeof createMockSpotifyPlayerClass>) {
  (window as { Spotify?: unknown }).Spotify = {
    Player: MockPlayerClass,
  };
}

/**
 * Combined setup helper - creates mock player, class, and sets up SDK.
 * Returns all pieces for verification. Always includes listeners for event tests.
 */
function setupPlayerTest(options: Omit<MockPlayerInstanceOptions, "listeners"> = {}) {
  const listeners: ListenerMap = {};
  const mockPlayerInstance = createMockPlayerInstance({ listeners, ...options });
  const MockSpotifyPlayer = createMockSpotifyPlayerClass(mockPlayerInstance);
  setupSpotifySDK(MockSpotifyPlayer);
  return { mockPlayerInstance, MockSpotifyPlayer, listeners };
}

// ============================================================================

describe("spotify-player", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Reset window.Spotify
    delete (window as { Spotify?: unknown }).Spotify;
    delete (window as { onSpotifyWebPlaybackSDKReady?: unknown }).onSpotifyWebPlaybackSDKReady;

    // Mock successful token fetch
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ access_token: "test-token" }),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("isSpotifySDKSupported", () => {
    it("returns true when all required features exist", () => {
      expect(isSpotifySDKSupported()).toBe(true);
    });
  });

  describe("initSpotifyPlayer", () => {
    // ========================================================================
    // Player Initialization Tests (split from monster test for clarity)
    // ========================================================================

    it("creates player with correct options when SDK is loaded", async () => {
      const { MockSpotifyPlayer } = setupPlayerTest();
      const controller = await initSpotifyPlayer();

      expect(controller).not.toBeNull();
      expect(MockSpotifyPlayer.lastOptions).toMatchObject({
        name: "AUDIO_QUEENDOM",
        volume: 0.5,
      });
    });

    it("returns controller with all required methods", async () => {
      setupPlayerTest();
      const controller = await initSpotifyPlayer();

      // Verify controller is not null and all methods are callable functions
      expect(controller).not.toBeNull();
      expect(typeof controller!.connect).toBe("function");
      expect(typeof controller!.disconnect).toBe("function");
      expect(typeof controller!.togglePlay).toBe("function");
      expect(typeof controller!.getAnalyserNode).toBe("function");
      expect(typeof controller!.getAudioContext).toBe("function");
      expect(typeof controller!.getState).toBe("function");
    });

    it("initializes with correct default state", async () => {
      setupPlayerTest();
      const controller = await initSpotifyPlayer();
      const state = controller!.getState();

      expect(state).toEqual({
        isReady: false,
        isPlaying: false,
        deviceId: null,
        currentTrack: null,
        position: 0,
        duration: 0,
        error: null,
      });
    });

    // ========================================================================
    // Event Handler Tests
    // ========================================================================

    it("handles 'ready' event - updates state with device ID", async () => {
      const { listeners } = setupPlayerTest();
      const onStateChange = vi.fn();
      await initSpotifyPlayer(onStateChange);

      listeners["ready"][0]({ device_id: "test-device-123" });

      expect(onStateChange).toHaveBeenCalledWith(
        expect.objectContaining({
          isReady: true,
          deviceId: "test-device-123",
          error: null,
        })
      );
    });

    it("handles 'not_ready' event - clears device ID", async () => {
      const { listeners } = setupPlayerTest();
      const onStateChange = vi.fn();
      await initSpotifyPlayer(onStateChange);

      listeners["not_ready"][0]({ device_id: "test-device-123" });

      expect(onStateChange).toHaveBeenCalledWith(
        expect.objectContaining({
          isReady: false,
          deviceId: null,
        })
      );
    });

    it("handles 'player_state_changed' with track - updates playback info", async () => {
      const { listeners } = setupPlayerTest();
      const onStateChange = vi.fn();
      await initSpotifyPlayer(onStateChange);

      listeners["player_state_changed"][0]({
        paused: false,
        position: 30000,
        duration: 180000,
        track_window: {
          current_track: {
            id: "track-123",
            name: "Test Song",
            artists: [{ name: "Artist 1" }, { name: "Artist 2" }],
            album: {
              name: "Test Album",
              images: [{ url: "https://example.com/art.jpg" }],
            },
          },
        },
      });

      expect(onStateChange).toHaveBeenCalledWith(
        expect.objectContaining({
          isPlaying: true,
          position: 30000,
          duration: 180000,
          currentTrack: {
            id: "track-123",
            name: "Test Song",
            artist: "Artist 1, Artist 2",
            albumArt: "https://example.com/art.jpg",
          },
        })
      );
    });

    it("handles 'player_state_changed' with null - clears playback state", async () => {
      const { listeners } = setupPlayerTest();
      const onStateChange = vi.fn();
      await initSpotifyPlayer(onStateChange);

      listeners["player_state_changed"][0](null);

      expect(onStateChange).toHaveBeenCalledWith(
        expect.objectContaining({
          isPlaying: false,
          currentTrack: null,
          position: 0,
          duration: 0,
        })
      );
    });

    // ========================================================================
    // Error Event Tests (each verifies specific error message)
    // ========================================================================

    it("handles 'initialization_error' event", async () => {
      const { listeners } = setupPlayerTest();
      const onStateChange = vi.fn();
      const onError = vi.fn();
      await initSpotifyPlayer(onStateChange, onError);

      listeners["initialization_error"][0]({ message: "Init failed" });

      expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "Init failed" }));
      expect(onStateChange).toHaveBeenCalledWith(expect.objectContaining({ error: "Init failed" }));
    });

    it("handles 'authentication_error' event", async () => {
      const { listeners } = setupPlayerTest();
      const onStateChange = vi.fn();
      const onError = vi.fn();
      await initSpotifyPlayer(onStateChange, onError);

      listeners["authentication_error"][0]({ message: "Auth failed" });

      expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "Auth failed" }));
      expect(onStateChange).toHaveBeenCalledWith(expect.objectContaining({ error: "Auth failed" }));
    });

    it("handles 'account_error' event - requires premium", async () => {
      const { listeners } = setupPlayerTest();
      const onStateChange = vi.fn();
      const onError = vi.fn();
      await initSpotifyPlayer(onStateChange, onError);

      listeners["account_error"][0]({ message: "Premium required" });

      expect(onError).toHaveBeenCalledWith(
        expect.objectContaining({ message: "Premium required" })
      );
      // account_error sets a user-friendly message
      expect(onStateChange).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Premium account required" })
      );
    });

    it("handles 'playback_error' event", async () => {
      const { listeners } = setupPlayerTest();
      const onStateChange = vi.fn();
      const onError = vi.fn();
      await initSpotifyPlayer(onStateChange, onError);

      listeners["playback_error"][0]({ message: "Playback failed" });

      expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "Playback failed" }));
      expect(onStateChange).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Playback failed" })
      );
    });

    // ========================================================================
    // Controller Method Tests
    // ========================================================================

    it("connect() calls player.connect and returns success", async () => {
      const { mockPlayerInstance } = setupPlayerTest();
      const controller = await initSpotifyPlayer();
      const success = await controller!.connect();

      expect(success).toBe(true);
      expect(mockPlayerInstance.connect).toHaveBeenCalledWith();
    });

    it("togglePlay() calls player.togglePlay", async () => {
      const { mockPlayerInstance } = setupPlayerTest();
      const controller = await initSpotifyPlayer();
      await controller!.togglePlay();

      expect(mockPlayerInstance.togglePlay).toHaveBeenCalledWith();
    });

    it("disconnect() cleans up player and resets state", async () => {
      const { mockPlayerInstance } = setupPlayerTest();
      const onStateChange = vi.fn();
      const controller = await initSpotifyPlayer(onStateChange);

      controller!.disconnect();

      expect(mockPlayerInstance.disconnect).toHaveBeenCalledWith();
      expect(onStateChange).toHaveBeenCalledWith(
        expect.objectContaining({
          isReady: false,
          isPlaying: false,
          deviceId: null,
          currentTrack: null,
        })
      );
    });

    // ========================================================================
    // Failure Scenarios
    // ========================================================================

    it("handles connect failure", async () => {
      setupPlayerTest({ connect: vi.fn().mockResolvedValue(false) });
      const onStateChange = vi.fn();
      const controller = await initSpotifyPlayer(onStateChange);

      const success = await controller!.connect();
      expect(success).toBe(false);
      expect(onStateChange).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Failed to connect to Spotify" })
      );
    });

    it("togglePlay throws when player not initialized", async () => {
      setupPlayerTest({ togglePlay: vi.fn().mockRejectedValue(new Error("Playback error")) });
      const controller = await initSpotifyPlayer();
      await expect(controller!.togglePlay()).rejects.toThrow("Playback error");
    });

    it("handles token refresh in getOAuthToken callback", async () => {
      let capturedGetOAuthToken: ((callback: (token: string) => void) => void) | null = null;
      const mockPlayerInstance = createMockPlayerInstance();

      // Custom class to capture getOAuthToken
      class MockSpotifyPlayer {
        constructor(options: { getOAuthToken: (callback: (token: string) => void) => void }) {
          capturedGetOAuthToken = options.getOAuthToken;
          return mockPlayerInstance;
        }
      }
      setupSpotifySDK(MockSpotifyPlayer as ReturnType<typeof createMockSpotifyPlayerClass>);

      await initSpotifyPlayer();

      // Test successful token refresh
      const callback = vi.fn();
      capturedGetOAuthToken!(callback);

      // Wait for async token fetch to complete
      await vi.waitFor(() => {
        expect(callback).toHaveBeenCalledWith("test-token");
      });
    });

    it("handles token refresh failure", async () => {
      let capturedGetOAuthToken: ((callback: (token: string) => void) => void) | null = null;
      const mockPlayerInstance = createMockPlayerInstance();

      // Custom class to capture getOAuthToken
      class MockSpotifyPlayer {
        constructor(options: { getOAuthToken: (callback: (token: string) => void) => void }) {
          capturedGetOAuthToken = options.getOAuthToken;
          return mockPlayerInstance;
        }
      }
      setupSpotifySDK(MockSpotifyPlayer as ReturnType<typeof createMockSpotifyPlayerClass>);

      const onError = vi.fn();
      const onStateChange = vi.fn();
      await initSpotifyPlayer(onStateChange, onError);

      // Make fetch fail
      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      const callback = vi.fn();
      capturedGetOAuthToken!(callback);

      // Wait for async error handling to complete
      await vi.waitFor(() => {
        expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "Network error" }));
      });

      expect(callback).not.toHaveBeenCalled();
      expect(onStateChange).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Token refresh failed" })
      );
    });

    it("returns null on SDK load timeout", async () => {
      vi.useFakeTimers();

      // No Spotify SDK loaded, no script exists
      document.querySelector = vi.fn().mockReturnValue(null);
      document.createElement = vi.fn().mockReturnValue({
        src: "",
        async: false,
        onerror: null,
      });
      document.body.appendChild = vi.fn();

      const onError = vi.fn();
      const controllerPromise = initSpotifyPlayer(undefined, onError);

      // Fast-forward past the timeout
      vi.advanceTimersByTime(11000);

      const controller = await controllerPromise;

      expect(controller).toBeNull();
      expect(onError).toHaveBeenCalledWith(
        expect.objectContaining({ message: "Spotify SDK load timeout" })
      );

      vi.useRealTimers();
    });

    it("calls onError when token fetch fails", async () => {
      const { MockSpotifyPlayer } = setupPlayerTest();
      mockFetch.mockResolvedValue({
        ok: false,
        status: 401,
      });

      const onError = vi.fn();
      const controller = await initSpotifyPlayer(undefined, onError);

      // Controller is returned before token fetch (which happens on SDK callback)
      expect(controller).not.toBeNull();

      // Trigger the getOAuthToken callback (simulates Spotify SDK requesting token)
      const getOAuthToken = MockSpotifyPlayer.lastOptions.getOAuthToken as (
        cb: (token: string) => void
      ) => void;
      const tokenCallback = vi.fn();
      getOAuthToken(tokenCallback);

      // Wait for async error handling to complete
      await vi.waitFor(() => {
        expect(onError).toHaveBeenCalledWith(
          expect.objectContaining({ message: "Failed to fetch Spotify access token" })
        );
      });

      // Token callback should not be called on failure
      expect(tokenCallback).not.toHaveBeenCalled();
    });

    it("handles track with no album art", async () => {
      const { listeners } = setupPlayerTest();
      const onStateChange = vi.fn();
      await initSpotifyPlayer(onStateChange);

      // Trigger state change with empty album images
      listeners["player_state_changed"][0]({
        paused: false,
        position: 0,
        duration: 180000,
        track_window: {
          current_track: {
            id: "track-123",
            name: "Test Song",
            artists: [{ name: "Artist" }],
            album: { name: "Album", images: [] },
          },
        },
      });

      expect(onStateChange).toHaveBeenCalledWith(
        expect.objectContaining({
          currentTrack: expect.objectContaining({
            albumArt: "",
          }),
        })
      );
    });

    it("handles AudioContext initialization failure", async () => {
      // Make AudioContext throw an error
      const originalAudioContext = global.AudioContext;
      global.AudioContext = class ThrowingAudioContext {
        constructor() {
          throw new Error("AudioContext not supported");
        }
      } as unknown as typeof AudioContext;

      const { listeners } = setupPlayerTest();
      const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const controller = await initSpotifyPlayer();

      // Trigger ready event to exercise audio context initialization
      listeners["ready"][0]({ device_id: "test-device" });

      expect(consoleSpy).toHaveBeenCalledWith(
        "Failed to initialize audio context:",
        expect.any(Error)
      );

      // getAnalyserNode should return null when initialization failed
      expect(controller!.getAnalyserNode()).toBeNull();
      expect(controller!.getAudioContext()).toBeNull();

      consoleSpy.mockRestore();
      global.AudioContext = originalAudioContext;
    });

    it("getAnalyserNode and getAudioContext return initialized values", async () => {
      const { listeners } = setupPlayerTest();
      const controller = await initSpotifyPlayer();

      // Before ready event, should be null
      expect(controller!.getAnalyserNode()).toBeNull();
      expect(controller!.getAudioContext()).toBeNull();

      // Trigger ready event to initialize audio context
      listeners["ready"][0]({ device_id: "test-device" });

      // After ready event with successful AudioContext, should have values
      const analyser = controller!.getAnalyserNode();
      const context = controller!.getAudioContext();

      expect(analyser).not.toBeNull();
      expect(context).not.toBeNull();
      expect(analyser).toHaveProperty("fftSize", 256);
    });

    it("handles existing script tag (SDK being loaded by another instance)", async () => {
      // Reset Spotify to undefined
      delete (window as { Spotify?: unknown }).Spotify;

      // Mock querySelector to find existing script
      const originalQuerySelector = document.querySelector.bind(document);
      document.querySelector = vi.fn().mockImplementation((selector: string) => {
        if (selector === 'script[src="https://sdk.scdn.co/spotify-player.js"]') {
          return { src: "https://sdk.scdn.co/spotify-player.js" }; // Script exists
        }
        return originalQuerySelector(selector);
      });

      const mockPlayerInstance = createMockPlayerInstance();
      const MockSpotifyPlayer = createMockSpotifyPlayerClass(mockPlayerInstance);

      const onError = vi.fn();
      const controllerPromise = initSpotifyPlayer(undefined, onError);

      // Simulate SDK finishing load - triggers onSpotifyWebPlaybackSDKReady
      (window as { Spotify?: unknown }).Spotify = { Player: MockSpotifyPlayer };
      window.onSpotifyWebPlaybackSDKReady?.();

      const controller = await controllerPromise;

      expect(controller).not.toBeNull();
      expect(onError).not.toHaveBeenCalled();
    });

    it("handles script load error", async () => {
      // Reset Spotify to undefined
      delete (window as { Spotify?: unknown }).Spotify;

      let scriptOnerror: (() => void) | null = null;

      // Mock querySelector to not find existing script
      document.querySelector = vi.fn().mockReturnValue(null);
      document.createElement = vi.fn().mockReturnValue({
        src: "",
        async: false,
        set onerror(handler: (() => void) | null) {
          scriptOnerror = handler;
        },
        get onerror(): (() => void) | null {
          return scriptOnerror;
        },
      });
      document.body.appendChild = vi.fn();

      const onError = vi.fn();
      const controllerPromise = initSpotifyPlayer(undefined, onError);

      // Trigger script error
      scriptOnerror!();

      const controller = await controllerPromise;

      expect(controller).toBeNull();
      expect(onError).toHaveBeenCalledWith(
        expect.objectContaining({ message: "Failed to load Spotify SDK" })
      );
    });

    it("loads SDK successfully via script onload callback", async () => {
      // Reset Spotify to undefined
      delete (window as { Spotify?: unknown }).Spotify;

      // Mock querySelector to not find existing script
      document.querySelector = vi.fn().mockReturnValue(null);
      document.createElement = vi.fn().mockReturnValue({
        src: "",
        async: false,
        onerror: null,
      });
      document.body.appendChild = vi.fn();

      const mockPlayerInstance = createMockPlayerInstance();
      const MockSpotifyPlayer = createMockSpotifyPlayerClass(mockPlayerInstance);

      const controllerPromise = initSpotifyPlayer();

      // Simulate SDK load - set Spotify and call ready callback
      (window as { Spotify?: unknown }).Spotify = { Player: MockSpotifyPlayer };
      window.onSpotifyWebPlaybackSDKReady?.();

      const controller = await controllerPromise;

      expect(controller).not.toBeNull();
    });

    it("togglePlay throws after disconnect (player set to null)", async () => {
      const { mockPlayerInstance } = setupPlayerTest();
      const controller = await initSpotifyPlayer();

      // Disconnect sets player to null
      controller!.disconnect();
      expect(mockPlayerInstance.disconnect).toHaveBeenCalled();

      // Now togglePlay should throw because player is null
      await expect(controller!.togglePlay()).rejects.toThrow("Player not initialized");
    });

    it("connect returns false after disconnect (player set to null)", async () => {
      setupPlayerTest();
      const controller = await initSpotifyPlayer();

      // Disconnect sets player to null
      controller!.disconnect();

      // Now connect should return false because player is null
      const success = await controller!.connect();
      expect(success).toBe(false);
    });

    // ========================================================================
    // Issue #156 Edge Cases
    // ========================================================================

    it("handles malformed Spotify SDK (Player undefined)", async () => {
      // Edge case: SDK loads but Player class is missing
      (window as { Spotify?: unknown }).Spotify = {}; // No Player property

      const onError = vi.fn();

      // Error is caught and returns null
      const controller = await initSpotifyPlayer(undefined, onError);

      expect(controller).toBeNull();
      expect(onError).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining("Player is not a constructor") })
      );
    });

    it("handles track with empty artists array", async () => {
      const { listeners } = setupPlayerTest();
      const onStateChange = vi.fn();
      await initSpotifyPlayer(onStateChange);

      // Trigger state change with empty artists
      listeners["player_state_changed"][0]({
        paused: false,
        position: 0,
        duration: 180000,
        track_window: {
          current_track: {
            id: "track-123",
            name: "Unknown Artist Track",
            artists: [], // Empty artists array
            album: { name: "Album", images: [{ url: "https://example.com/art.jpg" }] },
          },
        },
      });

      expect(onStateChange).toHaveBeenCalledWith(
        expect.objectContaining({
          currentTrack: expect.objectContaining({
            artist: "", // Empty string when no artists
          }),
        })
      );
    });

    it("handles rapid connect/disconnect without crash", async () => {
      const { mockPlayerInstance } = setupPlayerTest();
      const controller = await initSpotifyPlayer();

      // Rapid connect/disconnect sequence
      const connectPromise = controller!.connect();
      controller!.disconnect();

      // Should not throw, connect may return false since player was disconnected
      const result = await connectPromise;
      expect(typeof result).toBe("boolean");
      expect(mockPlayerInstance.disconnect).toHaveBeenCalled();
    });

    it("handles state change with track but no track_window", async () => {
      const { listeners } = setupPlayerTest();
      const onStateChange = vi.fn();
      await initSpotifyPlayer(onStateChange);

      // Edge case: playerState exists but track_window.current_track is null
      listeners["player_state_changed"][0]({
        paused: true,
        position: 0,
        duration: 0,
        track_window: {
          current_track: null,
        },
      });

      expect(onStateChange).toHaveBeenCalledWith(
        expect.objectContaining({
          isPlaying: false,
          currentTrack: null,
        })
      );
    });

    it("handles multiple disconnect calls gracefully", async () => {
      const { mockPlayerInstance } = setupPlayerTest();
      const controller = await initSpotifyPlayer();

      // Multiple disconnects should not throw
      controller!.disconnect();
      controller!.disconnect();
      controller!.disconnect();

      // disconnect should only be called once on the actual player
      // (subsequent calls hit player = null)
      expect(mockPlayerInstance.disconnect).toHaveBeenCalledTimes(1);
    });
  });
});
