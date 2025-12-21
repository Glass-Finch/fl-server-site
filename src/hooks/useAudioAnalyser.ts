/**
 * Audio Analyser Hook
 *
 * Provides real-time frequency data from Web Audio API AnalyserNode
 * for driving the waveform visualization.
 *
 * Issue #13: Create audio analyser hook
 * Issue #6: Waveform not audio-reactive
 */

"use client";

import { useEffect, useState, useRef } from "react";
import { BREATHING_CYCLE_MS } from "@/lib/constants";

export interface FrequencyBands {
  bass: number[]; // Low frequencies (0-8 bins)
  mid: number[]; // Mid frequencies (9-32 bins)
  treble: number[]; // High frequencies (33-64 bins)
  all: number[]; // All frequency bins
  average: number; // Overall average (0-1)
  bassAverage: number; // Bass average (0-1)
  midAverage: number; // Mid average (0-1)
  trebleAverage: number; // Treble average (0-1)
}

export interface AudioVisualizationResult {
  data: FrequencyBands;
  isRealAudio: boolean;
}

const DEFAULT_BANDS: FrequencyBands = {
  bass: [],
  mid: [],
  treble: [],
  all: [],
  average: 0,
  bassAverage: 0,
  midAverage: 0,
  trebleAverage: 0,
};

/** Split frequency data into bass/mid/treble bands */
function splitFrequencyBands(data: number[], binCount: number) {
  const bassEnd = Math.floor(binCount * 0.125); // 0-12.5%
  const midEnd = Math.floor(binCount * 0.5); // 12.5-50%
  return {
    bass: data.slice(0, bassEnd),
    mid: data.slice(bassEnd, midEnd),
    treble: data.slice(midEnd),
  };
}

/** Calculate average of number array */
const calculateAverage = (arr: number[]): number =>
  arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;

/**
 * Hook to extract frequency data from a Web Audio API AnalyserNode.
 *
 * @param analyserNode - The AnalyserNode to read frequency data from
 * @param binCount - Number of frequency bins to use (default: 64)
 * @returns FrequencyBands with separated frequency ranges
 */
export function useAudioAnalyser(
  analyserNode: AnalyserNode | null,
  binCount: number = 64
): FrequencyBands {
  const [frequencyBands, setFrequencyBands] = useState<FrequencyBands>(DEFAULT_BANDS);
  const animationRef = useRef<number | null>(null);

  useEffect(() => {
    if (!analyserNode) {
      setFrequencyBands(DEFAULT_BANDS);
      return;
    }

    // Create typed array for frequency data
    const dataArray = new Uint8Array(analyserNode.frequencyBinCount);

    const update = () => {
      if (!analyserNode) return;

      // Get frequency data
      analyserNode.getByteFrequencyData(dataArray);

      // Extract relevant bins (typically first 64)
      const data = Array.from(dataArray.slice(0, binCount));

      // Normalize to 0-1 range
      const normalized = data.map((v) => v / 255);

      // Split into frequency bands
      const { bass, mid, treble } = splitFrequencyBands(normalized, binCount);

      setFrequencyBands({
        bass,
        mid,
        treble,
        all: normalized,
        average: calculateAverage(normalized),
        bassAverage: calculateAverage(bass),
        midAverage: calculateAverage(mid),
        trebleAverage: calculateAverage(treble),
      });

      animationRef.current = requestAnimationFrame(update);
    };

    update();

    return () => {
      if (animationRef.current !== null) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [analyserNode, binCount]);

  return frequencyBands;
}

/**
 * Simulated audio data based on track tempo and energy.
 * Used as fallback when real audio analysis is unavailable.
 *
 * Issue #14: Implement fallback audio animation
 * Issue #26.4: Added position-based beat sync
 *
 * @param tempo - Track BPM (default: 120)
 * @param energy - Track energy 0-1 (default: 0.5)
 * @param isPlaying - Whether audio is currently playing
 * @param binCount - Number of frequency bins to simulate
 * @param position - Optional playback position in ms for beat sync
 */
export function useSimulatedAudio(
  tempo: number = 120,
  energy: number = 0.5,
  isPlaying: boolean = true,
  binCount: number = 48,
  position?: number
): FrequencyBands {
  const [frequencyBands, setFrequencyBands] = useState<FrequencyBands>(DEFAULT_BANDS);
  const animationRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(Date.now());

  useEffect(() => {
    // Issue #47: Subtle breathing animation when idle
    if (!isPlaying) {
      const breathe = () => {
        const now = Date.now();
        const phase = (now % BREATHING_CYCLE_MS) / BREATHING_CYCLE_MS;

        // Gentle sine wave for breathing effect (0.1 to 0.25 range)
        const breathValue = 0.15 + 0.1 * Math.sin(phase * Math.PI * 2);

        // Create subtle variation across bins
        const idleBars: number[] = [];
        for (let i = 0; i < binCount; i++) {
          // Slight wave across bars for organic feel
          const waveOffset = Math.sin(i * 0.2 + phase * Math.PI * 2) * 0.03;
          idleBars.push(Math.max(0.08, breathValue + waveOffset));
        }

        const { bass, mid, treble } = splitFrequencyBands(idleBars, binCount);

        setFrequencyBands({
          bass,
          mid,
          treble,
          all: idleBars,
          average: breathValue,
          bassAverage: breathValue,
          midAverage: breathValue,
          trebleAverage: breathValue,
        });

        animationRef.current = requestAnimationFrame(breathe);
      };

      breathe();

      return () => {
        if (animationRef.current !== null) {
          cancelAnimationFrame(animationRef.current);
        }
      };
    }

    const beatDuration = 60000 / tempo; // ms per beat
    const baseEnergy = Math.max(0.3, Math.min(1, energy));

    const update = () => {
      const now = Date.now();
      // Use external position if provided, otherwise use internal timing
      const elapsed = position !== undefined ? position : now - startTimeRef.current;

      // Beat phase (0-1 for each beat)
      const beatPhase = (elapsed % beatDuration) / beatDuration;

      // Simulate frequency bands with different characteristics
      const simulated: number[] = [];

      for (let i = 0; i < binCount; i++) {
        const binRatio = i / binCount;

        // Bass bins: strong on beat
        // Mid bins: syncopated rhythm
        // Treble bins: high frequency variation

        let value: number;

        if (binRatio < 0.125) {
          // Bass - strong beat pulse
          const beatPulse = Math.pow(Math.cos(beatPhase * Math.PI * 2), 2);
          value = baseEnergy * (0.5 + 0.5 * beatPulse);
        } else if (binRatio < 0.5) {
          // Mid - syncopated with some noise
          const midPhase = (elapsed / beatDuration) * 2 + binRatio * 4;
          value = baseEnergy * (0.4 + 0.3 * Math.sin(midPhase * Math.PI) + Math.random() * 0.2);
        } else {
          // Treble - high frequency shimmer
          const treblePhase = elapsed / 100 + i * 0.5;
          value = baseEnergy * (0.3 + 0.2 * Math.sin(treblePhase) + Math.random() * 0.3);
        }

        // Add some variation based on position for visual interest
        const positionVariation = Math.sin(i * 0.3 + elapsed / 500) * 0.1;
        value = Math.max(0, Math.min(1, value + positionVariation));

        simulated.push(value);
      }

      // Split into bands
      const { bass, mid, treble } = splitFrequencyBands(simulated, binCount);

      setFrequencyBands({
        bass,
        mid,
        treble,
        all: simulated,
        average: calculateAverage(simulated),
        bassAverage: calculateAverage(bass),
        midAverage: calculateAverage(mid),
        trebleAverage: calculateAverage(treble),
      });

      animationRef.current = requestAnimationFrame(update);
    };

    update();

    return () => {
      if (animationRef.current !== null) {
        cancelAnimationFrame(animationRef.current);
      }
    };
    // Note: position intentionally excluded from deps - it changes every frame
    // and would cause infinite re-renders. The RAF loop reads current value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tempo, energy, isPlaying, binCount]);

  return frequencyBands;
}

/**
 * Combined hook that uses real audio when available, falls back to simulation.
 *
 * @param analyserNode - Web Audio API AnalyserNode (null if unavailable)
 * @param tempo - Fallback tempo for simulation
 * @param energy - Fallback energy for simulation
 * @param isPlaying - Whether audio is playing
 * @param binCount - Number of frequency bins
 */
export function useAudioVisualization(
  analyserNode: AnalyserNode | null,
  tempo: number = 120,
  energy: number = 0.5,
  isPlaying: boolean = true,
  binCount: number = 48
): AudioVisualizationResult {
  const realAudio = useAudioAnalyser(analyserNode, binCount);
  const simulatedAudio = useSimulatedAudio(tempo, energy, isPlaying, binCount);

  // Use real audio if we have an analyser and it's producing data
  const hasRealData = analyserNode !== null && realAudio.average > 0.01;

  return {
    data: hasRealData ? realAudio : simulatedAudio,
    isRealAudio: hasRealData,
  };
}
