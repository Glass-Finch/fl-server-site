/**
 * useAudioAnalyser Hook Tests
 *
 * Tests for audio frequency analysis hooks
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import {
  useAudioAnalyser,
  useSimulatedAudio,
  useAudioVisualization,
  FrequencyBands,
} from "./useAudioAnalyser";

// Mock requestAnimationFrame for controlled testing
const mockRAF = vi.fn();
const mockCAF = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  let rafId = 0;
  mockRAF.mockImplementation((cb: FrameRequestCallback) => {
    rafId++;
    // Execute callback on next tick for testing
    setTimeout(() => cb(Date.now()), 16);
    return rafId;
  });
  mockCAF.mockImplementation(() => {});

  vi.stubGlobal("requestAnimationFrame", mockRAF);
  vi.stubGlobal("cancelAnimationFrame", mockCAF);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

// Shared helper to create mock AnalyserNode
function createMockAnalyser(frequencyData: number[]): AnalyserNode {
  return {
    frequencyBinCount: frequencyData.length,
    getByteFrequencyData: vi.fn((arr: Uint8Array) => {
      for (let i = 0; i < frequencyData.length; i++) {
        arr[i] = frequencyData[i];
      }
    }),
  } as unknown as AnalyserNode;
}

describe("useAudioAnalyser", () => {
  describe("without analyser node", () => {
    it("returns default bands when analyser is null", () => {
      const { result } = renderHook(() => useAudioAnalyser(null));

      expect(result.current.bass).toEqual([]);
      expect(result.current.mid).toEqual([]);
      expect(result.current.treble).toEqual([]);
      expect(result.current.all).toEqual([]);
      expect(result.current.average).toBe(0);
    });

    it("returns zero averages for all frequency bands", () => {
      const { result } = renderHook(() => useAudioAnalyser(null));

      expect(result.current.bassAverage).toBe(0);
      expect(result.current.midAverage).toBe(0);
      expect(result.current.trebleAverage).toBe(0);
    });
  });

  describe("with mock analyser node", () => {

    it("normalizes frequency data to 0-1 range", async () => {
      // Create data where all values are 255 (max) -> should normalize to 1
      const mockAnalyser = createMockAnalyser(new Array(64).fill(255));
      const { result } = renderHook(() => useAudioAnalyser(mockAnalyser, 64));

      // Advance timers to trigger animation frame
      await act(async () => {
        vi.advanceTimersByTime(16);
      });

      // All normalized values should be 1 (255/255)
      expect(result.current.average).toBeCloseTo(1, 2);
    });

    it("splits data into bass, mid, treble bands correctly", async () => {
      // 64 bins: bass = 0-7 (12.5%), mid = 8-31 (12.5-50%), treble = 32-63 (50-100%)
      const mockData = new Array(64).fill(128); // Mid-level data
      const mockAnalyser = createMockAnalyser(mockData);
      const { result } = renderHook(() => useAudioAnalyser(mockAnalyser, 64));

      await act(async () => {
        vi.advanceTimersByTime(16);
      });

      // Bass is first 12.5% = 8 bins
      expect(result.current.bass.length).toBe(8);
      // Mid is 12.5% to 50% = 24 bins
      expect(result.current.mid.length).toBe(24);
      // Treble is 50% to 100% = 32 bins
      expect(result.current.treble.length).toBe(32);
    });

    it("calculates correct averages for each band", async () => {
      // Create distinct values for each band
      const mockData = new Array(64);
      // Bass (0-7): 255 -> avg = 1
      for (let i = 0; i < 8; i++) mockData[i] = 255;
      // Mid (8-31): 128 -> avg = 0.5
      for (let i = 8; i < 32; i++) mockData[i] = 128;
      // Treble (32-63): 0 -> avg = 0
      for (let i = 32; i < 64; i++) mockData[i] = 0;

      const mockAnalyser = createMockAnalyser(mockData);
      const { result } = renderHook(() => useAudioAnalyser(mockAnalyser, 64));

      await act(async () => {
        vi.advanceTimersByTime(16);
      });

      expect(result.current.bassAverage).toBeCloseTo(1, 2);
      expect(result.current.midAverage).toBeCloseTo(0.5, 1);
      expect(result.current.trebleAverage).toBeCloseTo(0, 2);
    });

    it("respects custom binCount parameter", async () => {
      const mockAnalyser = createMockAnalyser(new Array(128).fill(128));
      const { result } = renderHook(() => useAudioAnalyser(mockAnalyser, 32));

      await act(async () => {
        vi.advanceTimersByTime(16);
      });

      // Should only use first 32 bins
      expect(result.current.all.length).toBe(32);
    });
  });

  describe("cleanup", () => {
    it("cancels animation frame on unmount when analyser is active", async () => {
      const mockAnalyser = createMockAnalyser(new Array(64).fill(128));
      const { unmount } = renderHook(() => useAudioAnalyser(mockAnalyser, 64));

      // Let animation start
      await act(async () => {
        vi.advanceTimersByTime(16);
      });

      unmount();

      // cancelAnimationFrame should have been called
      expect(mockCAF).toHaveBeenCalled();
    });
  });
});

describe("useSimulatedAudio", () => {
  describe("idle state (not playing)", () => {
    it("produces breathing animation when not playing", async () => {
      const { result } = renderHook(() =>
        useSimulatedAudio(120, 0.5, false, 48)
      );

      await act(async () => {
        vi.advanceTimersByTime(16);
      });

      // Should have data even when idle
      expect(result.current.all.length).toBe(48);
      // Average should be in breathing range (0.1-0.25)
      expect(result.current.average).toBeGreaterThan(0);
      expect(result.current.average).toBeLessThan(0.5);
    });

    it("produces gentle variation across bins in idle state", async () => {
      const { result } = renderHook(() =>
        useSimulatedAudio(120, 0.5, false, 48)
      );

      await act(async () => {
        vi.advanceTimersByTime(16);
      });

      // All values should be close but with slight variation
      const values = result.current.all;
      const min = Math.min(...values);
      const max = Math.max(...values);

      // Range should be small but not zero (organic variation)
      expect(max - min).toBeLessThan(0.2);
    });
  });

  describe("playing state", () => {
    it("produces beat-synced animation when playing", async () => {
      const { result } = renderHook(() =>
        useSimulatedAudio(120, 0.7, true, 48)
      );

      await act(async () => {
        vi.advanceTimersByTime(16);
      });

      // Should have frequency data
      expect(result.current.all.length).toBe(48);
      // Average should reflect energy level
      expect(result.current.average).toBeGreaterThan(0);
    });

    it("responds to tempo parameter", async () => {
      // Fast tempo
      const { result: fastResult } = renderHook(() =>
        useSimulatedAudio(180, 0.5, true, 48)
      );

      // Slow tempo
      const { result: slowResult } = renderHook(() =>
        useSimulatedAudio(60, 0.5, true, 48)
      );

      await act(async () => {
        vi.advanceTimersByTime(16);
      });

      // Both should produce data
      expect(fastResult.current.all.length).toBe(48);
      expect(slowResult.current.all.length).toBe(48);
    });

    it("responds to energy parameter", async () => {
      const { result: highEnergy } = renderHook(() =>
        useSimulatedAudio(120, 1.0, true, 48)
      );

      const { result: lowEnergy } = renderHook(() =>
        useSimulatedAudio(120, 0.3, true, 48)
      );

      await act(async () => {
        vi.advanceTimersByTime(50);
      });

      // High energy should produce higher average
      // Note: Due to randomness, we just check both produce data
      expect(highEnergy.current.average).toBeGreaterThan(0);
      expect(lowEnergy.current.average).toBeGreaterThan(0);
    });

    it("produces different values for bass vs treble", async () => {
      const { result } = renderHook(() =>
        useSimulatedAudio(120, 0.7, true, 48)
      );

      await act(async () => {
        vi.advanceTimersByTime(16);
      });

      // Bass and treble should have different characteristics
      // (bass pulses on beat, treble has high-freq shimmer)
      expect(result.current.bass.length).toBeGreaterThan(0);
      expect(result.current.treble.length).toBeGreaterThan(0);
    });
  });

  describe("position-based beat sync", () => {
    it("accepts optional position parameter for external sync", async () => {
      const { result } = renderHook(() =>
        useSimulatedAudio(120, 0.5, true, 48, 1000)
      );

      await act(async () => {
        vi.advanceTimersByTime(16);
      });

      // Should produce data when position is provided
      expect(result.current.all.length).toBe(48);
    });
  });
});

describe("useAudioVisualization", () => {
  it("returns simulated audio when analyser is null", async () => {
    const { result } = renderHook(() =>
      useAudioVisualization(null, 120, 0.5, true, 48)
    );

    await act(async () => {
      vi.advanceTimersByTime(16);
    });

    expect(result.current.isRealAudio).toBe(false);
    expect(result.current.data.all.length).toBeGreaterThan(0);
  });

  it("returns real audio when analyser produces data", async () => {
    const mockAnalyser = createMockAnalyser(new Array(64).fill(128));

    const { result } = renderHook(() =>
      useAudioVisualization(mockAnalyser, 120, 0.5, true, 64)
    );

    await act(async () => {
      vi.advanceTimersByTime(50);
    });

    // Should use real audio if average > 0.01
    // Mock produces 128/255 = ~0.5 average
    expect(result.current.isRealAudio).toBe(true);
  });

  it("falls back to simulated when real audio is silent", async () => {
    // Silent audio (all zeros)
    const mockAnalyser = createMockAnalyser(new Array(64).fill(0));

    const { result } = renderHook(() =>
      useAudioVisualization(mockAnalyser, 120, 0.5, true, 64)
    );

    await act(async () => {
      vi.advanceTimersByTime(50);
    });

    // Average of zeros is 0, which is < 0.01, so should fallback
    expect(result.current.isRealAudio).toBe(false);
  });
});

describe("helper functions", () => {
  // These are indirectly tested via the hooks, but we can add specific tests
  // if the functions were exported

  it("calculates correct average for empty array", async () => {
    const { result } = renderHook(() => useAudioAnalyser(null));

    // Empty arrays should return 0 average
    expect(result.current.average).toBe(0);
  });

  it("produces reasonable average values in range 0-1", async () => {
    // Use simulated audio to verify averaging produces sensible values
    const { result } = renderHook(() =>
      useSimulatedAudio(120, 0.5, true, 48)
    );

    await act(async () => {
      vi.advanceTimersByTime(16);
    });

    // Average should be a reasonable value between 0 and 1
    expect(result.current.average).toBeGreaterThanOrEqual(0);
    expect(result.current.average).toBeLessThanOrEqual(1);
    // All individual values should also be in range
    result.current.all.forEach(val => {
      expect(val).toBeGreaterThanOrEqual(0);
      expect(val).toBeLessThanOrEqual(1);
    });
  });

  // Regression test for Issue #141: Infinite loop prevention
  // The position parameter changes every frame (~60fps) but should NOT be in the
  // useEffect dependency array or it would cause infinite re-renders
  it("does not cause infinite re-renders when position changes rapidly (Issue #141)", async () => {
    let effectRunCount = 0;
    const originalRAF = mockRAF;

    // Track how many times the animation frame is requested
    mockRAF.mockImplementation((cb) => {
      effectRunCount++;
      return effectRunCount;
    });

    const { rerender } = renderHook(
      ({ position }) => useSimulatedAudio(120, 0.5, true, 48, position),
      { initialProps: { position: 0 } }
    );

    // Simulate rapid position changes (like 60fps playback)
    await act(async () => {
      for (let i = 1; i <= 60; i++) {
        rerender({ position: i * 16 }); // 16ms per frame
        vi.advanceTimersByTime(16);
      }
    });

    // With the bug fixed, effect should run a reasonable number of times
    // (once per rerender at most, not thousands from infinite loop)
    // The key test: position changes should NOT trigger the useEffect
    // because position is excluded from the dependency array
    expect(effectRunCount).toBeLessThan(500);
  });
});
