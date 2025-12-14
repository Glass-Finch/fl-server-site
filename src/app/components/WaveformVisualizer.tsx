"use client";

import { useEffect, useState, useRef } from "react";
import type { FrequencyBands } from "../../hooks/useAudioAnalyser";

interface WaveformVisualizerProps {
  orientation?: "horizontal" | "vertical";
  frequencyData?: FrequencyBands | null;
  isTransitioning?: boolean;
}

/**
 * Waveform visualizer - 1px line that oscillates with the music
 *
 * The line is always 1px thick but its position moves up/down
 * (or left/right for vertical orientation) by up to 25px based
 * on audio intensity. Creates a wobbling/fluctuating effect
 * synced to the BPM.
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
      // Amplify average for more dynamic range (0-1 maps to 0-1 intensity)
      setIntensity(Math.min(1, frequencyData.average * 1.5));
      return;
    }

    // Fallback: internal breathing animation (safety net if hook fails)
    // Note: useSimulatedAudio always provides data, so this rarely triggers.
    // Kept as defensive fallback in case upstream hook behavior changes.
    const breathe = () => {
      const now = Date.now();
      const phase = (now % 4000) / 4000; // 4 second cycle
      // Range 0.2-0.5 for visible breathing animation (11-20px line)
      const breath = 0.35 + 0.15 * Math.sin(phase * Math.PI * 2);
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

  // Line is always 1px thick, but its vertical position oscillates
  // up to 25px above/below center in time with the music
  const LINE_THICKNESS = 1;
  const MAX_DISPLACEMENT = 25;

  // Calculate vertical displacement - oscillates with time, amplitude driven by intensity
  // The sin wave creates up/down movement, intensity controls how far it moves
  const displacement = Math.sin(Date.now() * 0.008) * intensity * MAX_DISPLACEMENT;
  const glowIntensity = intensity > 0.5 ? intensity * 0.3 : 0;

  // Fade opacity during track transitions
  const transitionOpacity = isTransitioning ? 0.2 : 1;

  if (orientation === "vertical") {
    // For vertical, displacement is horizontal (left/right)
    const horizontalDisplacement = Math.sin(Date.now() * 0.008) * intensity * MAX_DISPLACEMENT;
    return (
      <div
        className="h-full w-full flex items-center justify-center transition-opacity duration-150"
        style={{ opacity: transitionOpacity }}
      >
        <div
          style={{
            width: `${LINE_THICKNESS}px`,
            height: "80%",
            transform: `translateX(${horizontalDisplacement}px)`,
            backgroundColor: `rgba(184, 115, 51, ${0.6 + intensity * 0.4})`,
            boxShadow: glowIntensity > 0
              ? `0 0 ${glowIntensity * 20}px rgba(184, 115, 51, ${glowIntensity})`
              : "none",
          }}
        />
      </div>
    );
  }

  // Horizontal orientation (default) - connects left panel to right panel
  // Line moves up/down (translateY) in time with the music
  return (
    <div
      className="w-full h-full flex items-center justify-center transition-opacity duration-150"
      style={{ opacity: transitionOpacity }}
    >
      <div
        style={{
          height: `${LINE_THICKNESS}px`,
          width: "100%",
          transform: `translateY(${displacement}px)`,
          backgroundColor: `rgba(184, 115, 51, ${0.6 + intensity * 0.4})`,
          boxShadow: glowIntensity > 0
            ? `0 0 ${glowIntensity * 12}px rgba(184, 115, 51, ${glowIntensity})`
            : "none",
        }}
      />
    </div>
  );
}
