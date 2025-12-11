/**
 * useBeatSync Hook
 *
 * Calculates beat phase from playback position and BPM.
 * Used to sync waveform animation with actual playback.
 *
 * Issue #26.4: ReccoBeats BPM Integration
 */

"use client";

import { useMemo } from "react";

export interface BeatSyncState {
  beatPhase: number;      // 0-1, where 0 is on-beat and 1 is just before next beat
  beatNumber: number;     // Current beat count from start
  isOnBeat: boolean;      // True when near a beat (within threshold)
  measurePhase: number;   // 0-1 within a 4-beat measure
  beatIntensity: number;  // 0-1, peaks on beat and decays
}

/**
 * Hook to sync animation with playback beat.
 *
 * @param position - Current playback position in milliseconds
 * @param tempo - Track BPM (default: 120)
 * @param isPlaying - Whether audio is currently playing
 * @returns BeatSyncState with beat phase and intensity
 */
export function useBeatSync(
  position: number,
  tempo: number = 120,
  isPlaying: boolean = true
): BeatSyncState {
  return useMemo(() => {
    if (!isPlaying || tempo <= 0) {
      return {
        beatPhase: 0,
        beatNumber: 0,
        isOnBeat: false,
        measurePhase: 0,
        beatIntensity: 0,
      };
    }

    // Calculate milliseconds per beat
    const msPerBeat = 60000 / tempo;

    // Calculate beat phase (0-1 within each beat)
    const beatPhase = (position % msPerBeat) / msPerBeat;

    // Calculate which beat we're on
    const beatNumber = Math.floor(position / msPerBeat);

    // Determine if we're "on beat" (within first 10% of beat)
    const beatThreshold = 0.1;
    const isOnBeat = beatPhase < beatThreshold;

    // Calculate measure phase (0-1 within 4-beat measure)
    const measurePhase = (position % (msPerBeat * 4)) / (msPerBeat * 4);

    // Calculate beat intensity - peaks at 1 on beat, decays exponentially
    // Uses cosine for smooth pulse that peaks at phase 0
    const decayFactor = 3; // Controls how fast intensity decays
    const beatIntensity = Math.pow(Math.cos(beatPhase * Math.PI), decayFactor);

    return {
      beatPhase,
      beatNumber,
      isOnBeat,
      measurePhase,
      beatIntensity: Math.max(0, beatIntensity),
    };
  }, [position, tempo, isPlaying]);
}
