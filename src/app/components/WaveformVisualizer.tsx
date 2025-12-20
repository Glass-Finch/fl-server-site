"use client";

import { useEffect, useRef, useCallback } from "react";
import SiriWave from "siriwave";
import type { FrequencyBands } from "../../hooks/useAudioAnalyser";
import {
  BREATHING_CYCLE_MS,
  WAVEFORM_BREATH_MIN,
  WAVEFORM_BREATH_RANGE,
  WAVEFORM_ACTIVE_MULTIPLIER,
} from "@/lib/constants";

// Copper color for siriwave
const COPPER_HEX = "#B87333";

interface WaveformVisualizerProps {
  frequencyData?: FrequencyBands | null;
  isTransitioning?: boolean;
  isPlaying?: boolean;
}

/**
 * Rolling waveform visualizer using siriwave library
 *
 * iOS-style multi-wave superposition effect that:
 * - Displays multiple interweaving sine waves
 * - Amplitude responds to audio intensity
 * - Copper color with glow effect
 * - Smooth transitions between play/pause states
 *
 * Issue #127: Replace single-line waveform with multi-wave superposition
 */
export default function WaveformVisualizer({
  frequencyData = null,
  isTransitioning = false,
  isPlaying = true,
}: WaveformVisualizerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const siriWaveRef = useRef<SiriWave | null>(null);
  const breathingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Calculate amplitude from frequency data or breathing animation
  const updateWaveform = useCallback(() => {
    if (!siriWaveRef.current) return;

    if (isPlaying && frequencyData && frequencyData.average > 0.01) {
      // Active playback: amplitude from audio intensity with larger spread
      const amplitude = Math.min(frequencyData.average * WAVEFORM_ACTIVE_MULTIPLIER, 1);
      const speed = 0.04 + frequencyData.average * 0.12;
      siriWaveRef.current.setAmplitude(amplitude);
      siriWaveRef.current.setSpeed(speed);
    } else {
      // Idle: gentle breathing animation
      const breathPhase = (Date.now() % BREATHING_CYCLE_MS) / BREATHING_CYCLE_MS;
      const breathValue =
        WAVEFORM_BREATH_MIN + WAVEFORM_BREATH_RANGE * Math.sin(breathPhase * Math.PI * 2);
      siriWaveRef.current.setAmplitude(breathValue);
      siriWaveRef.current.setSpeed(0.02);
    }
  }, [isPlaying, frequencyData]);

  // Initialize siriwave
  useEffect(() => {
    if (!containerRef.current || siriWaveRef.current) return;

    siriWaveRef.current = new SiriWave({
      container: containerRef.current,
      style: "ios",
      color: COPPER_HEX,
      autostart: true,
      cover: true,
      speed: 0.02,
      amplitude: WAVEFORM_BREATH_MIN,
      frequency: 4, // Higher frequency = more waves, less flat edges
    });

    return () => {
      if (siriWaveRef.current) {
        siriWaveRef.current.dispose();
        siriWaveRef.current = null;
      }
    };
  }, []);

  // Update waveform when frequency data changes
  useEffect(() => {
    updateWaveform();
  }, [updateWaveform]);

  // Breathing animation interval when idle
  useEffect(() => {
    if (!isPlaying || !frequencyData || frequencyData.average <= 0.01) {
      // Start breathing animation
      breathingIntervalRef.current = setInterval(updateWaveform, 50);
    } else {
      // Clear interval when playing
      if (breathingIntervalRef.current) {
        clearInterval(breathingIntervalRef.current);
        breathingIntervalRef.current = null;
      }
    }

    return () => {
      if (breathingIntervalRef.current) {
        clearInterval(breathingIntervalRef.current);
        breathingIntervalRef.current = null;
      }
    };
  }, [isPlaying, frequencyData, updateWaveform]);

  // Page Visibility: pause/resume animation
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!siriWaveRef.current) return;
      if (document.hidden) {
        siriWaveRef.current.stop();
      } else {
        siriWaveRef.current.start();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  return (
    <div
      ref={containerRef}
      className="w-full h-full transition-opacity duration-150"
      style={{
        opacity: isTransitioning ? 0.2 : 1,
        filter: "drop-shadow(0 0 8px rgba(184, 115, 51, 0.6))",
      }}
    />
  );
}
