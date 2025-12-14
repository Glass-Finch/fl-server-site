"use client";

import { useEffect, useState, useRef } from "react";
import type { FrequencyBands } from "../../hooks/useAudioAnalyser";

interface WaveformVisualizerProps {
  orientation?: "horizontal" | "vertical";
  frequencyData?: FrequencyBands | null;
  isTransitioning?: boolean;
}

/**
 * Simple pulsing line visualizer
 *
 * Shows a single line that expands based on audio energy.
 * Minimal aesthetic - just a breathing copper line.
 */
export default function WaveformVisualizer({
  orientation = "horizontal",
  frequencyData = null,
  isTransitioning = false,
}: WaveformVisualizerProps) {
  const [intensity, setIntensity] = useState(0.3);
  const animationRef = useRef<number | null>(null);

  // Use frequency data from useSimulatedAudio hook
  // The hook provides breathing animation when not playing
  useEffect(() => {
    // If we have frequency data, use it directly
    // useSimulatedAudio handles both playing (BPM-sync) and idle (breathing) states
    if (frequencyData && frequencyData.average > 0.01) {
      setIntensity(0.2 + frequencyData.average * 0.6);
      return;
    }

    // Fallback: internal breathing animation (safety net if hook fails)
    // Note: useSimulatedAudio always provides data, so this rarely triggers.
    // Kept as defensive fallback in case upstream hook behavior changes.
    const breathe = () => {
      const now = Date.now();
      const phase = (now % 4000) / 4000; // 4 second cycle
      const breath = 0.25 + 0.15 * Math.sin(phase * Math.PI * 2);
      setIntensity(breath);
      animationRef.current = requestAnimationFrame(breathe);
    };

    breathe();

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [frequencyData]);

  const lineThickness = Math.max(1, intensity * 4); // 1-4px (thinner)
  const glowIntensity = intensity > 0.5 ? intensity * 0.5 : 0;

  // Fade opacity during track transitions
  const transitionOpacity = isTransitioning ? 0.2 : 1;

  if (orientation === "vertical") {
    return (
      <div
        className="h-full w-full flex items-center justify-center transition-opacity duration-150"
        style={{ opacity: transitionOpacity }}
      >
        <div
          className="rounded-full transition-all duration-100"
          style={{
            width: `${lineThickness}px`,
            height: "80%",
            backgroundColor: `rgba(184, 115, 51, ${0.5 + intensity * 0.5})`,
            boxShadow: glowIntensity > 0
              ? `0 0 ${glowIntensity * 20}px rgba(184, 115, 51, ${glowIntensity})`
              : "none",
          }}
        />
      </div>
    );
  }

  // Horizontal orientation (default) - connects left panel to right panel
  return (
    <div
      className="w-full h-full flex items-center justify-center transition-opacity duration-150"
      style={{ opacity: transitionOpacity }}
    >
      <div
        className="transition-all duration-100"
        style={{
          height: `${lineThickness}px`,
          width: "100%",
          backgroundColor: `rgba(184, 115, 51, ${0.5 + intensity * 0.5})`,
          boxShadow: glowIntensity > 0
            ? `0 0 ${glowIntensity * 12}px rgba(184, 115, 51, ${glowIntensity})`
            : "none",
        }}
      />
    </div>
  );
}
