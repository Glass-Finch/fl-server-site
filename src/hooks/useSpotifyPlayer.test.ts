/**
 * useSpotifyPlayer localStorage Tests
 *
 * Tests for shuffle/repeat settings persistence (Issue #177).
 * Only tests localStorage functionality - SDK integration is tested manually.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getStoredSettings,
  saveSettings,
  PLAYER_SETTINGS_KEY,
  type PlayerSettings,
} from "./useSpotifyPlayer";

// Mock localStorage
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: vi.fn((key: string) => store[key] || null),
    setItem: vi.fn((key: string, value: string) => {
      store[key] = value;
    }),
    removeItem: vi.fn((key: string) => {
      delete store[key];
    }),
    clear: vi.fn(() => {
      store = {};
    }),
    _getStore: () => store,
  };
})();

Object.defineProperty(window, "localStorage", { value: localStorageMock });

describe("useSpotifyPlayer - localStorage persistence (Issue #177)", () => {
  beforeEach(() => {
    localStorageMock.clear();
    vi.clearAllMocks();
  });

  describe("getStoredSettings", () => {
    it("returns null when localStorage is empty", () => {
      const result = getStoredSettings();
      expect(result).toBeNull();
      expect(localStorageMock.getItem).toHaveBeenCalledWith(PLAYER_SETTINGS_KEY);
    });

    it("returns parsed settings when localStorage has valid JSON", () => {
      const settings: PlayerSettings = { shuffle: true, repeatMode: "track" };
      localStorageMock.setItem(PLAYER_SETTINGS_KEY, JSON.stringify(settings));

      const result = getStoredSettings();
      expect(result).toEqual({ shuffle: true, repeatMode: "track" });
    });

    it("returns null when localStorage has invalid JSON", () => {
      // Directly set invalid JSON in store
      localStorageMock.getItem.mockReturnValueOnce("not valid json {{{");

      const result = getStoredSettings();
      expect(result).toBeNull();
    });

    it("returns null when localStorage throws", () => {
      localStorageMock.getItem.mockImplementationOnce(() => {
        throw new Error("localStorage error");
      });

      const result = getStoredSettings();
      expect(result).toBeNull();
    });
  });

  describe("saveSettings", () => {
    it("saves settings to localStorage with correct key", () => {
      const settings: PlayerSettings = { shuffle: true, repeatMode: "context" };
      saveSettings(settings);

      expect(localStorageMock.setItem).toHaveBeenCalledWith(
        PLAYER_SETTINGS_KEY,
        JSON.stringify({ shuffle: true, repeatMode: "context" })
      );
    });

    it("saves shuffle=false and repeatMode=off correctly", () => {
      const settings: PlayerSettings = { shuffle: false, repeatMode: "off" };
      saveSettings(settings);

      expect(localStorageMock.setItem).toHaveBeenCalledWith(
        PLAYER_SETTINGS_KEY,
        JSON.stringify({ shuffle: false, repeatMode: "off" })
      );
    });

    it("handles localStorage errors silently (quota exceeded)", () => {
      localStorageMock.setItem.mockImplementationOnce(() => {
        throw new Error("Quota exceeded");
      });

      // Should not throw
      expect(() =>
        saveSettings({ shuffle: false, repeatMode: "off" })
      ).not.toThrow();
    });
  });

  describe("key constant", () => {
    it("uses the correct localStorage key", () => {
      expect(PLAYER_SETTINGS_KEY).toBe("audio-queendom-player-settings");
    });
  });
});
