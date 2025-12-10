"use client";

import { useEffect, useState, useRef } from "react";
import type { FrequencyBands } from "../../hooks/useAudioAnalyser";

interface WaveformVisualizerProps {
  barCount?: number;
  isActive?: boolean;
  orientation?: "horizontal" | "vertical";
  /** Real audio frequency data from useAudioAnalyser hook */
  frequencyData?: FrequencyBands | null;
  /** Show indicator when using real audio (default: true) */
  showAudioIndicator?: boolean;
}

/**
 * Audio-reactive waveform visualizer
 *
 * Issue #6: Waveform not audio-reactive
 * Issue #16: Enhance waveform with directional flow
 *
 * Accepts real frequency data from Web Audio API via frequencyData prop.
 * Falls back to sophisticated simulation when no data is provided.
 */
export default function WaveformVisualizer({
  barCount = 48,
  isActive = true,
  orientation = "horizontal",
  frequencyData = null,
  showAudioIndicator = true,
}: WaveformVisualizerProps) {
  const [bars, setBars] = useState<number[]>([]);
  const animationRef = useRef<number | null>(null);
  const lastUpdateRef = useRef<number>(0);

  // Check if we're using real audio data
  const hasRealAudio = frequencyData !== null && frequencyData.average > 0.01;

  // Initialize bars with random heights
  useEffect(() => {
    setBars(Array.from({ length: barCount }, () => Math.random()));
  }, [barCount]);

  // Update bars from real frequency data when available
  useEffect(() => {
    if (!isActive || !hasRealAudio || !frequencyData) return;

    // Map frequency data to bar heights
    const mappedBars: number[] = [];
    const { all } = frequencyData;

    for (let i = 0; i < barCount; i++) {
      // Map bar index to frequency bin index
      const freqIndex = Math.floor((i / barCount) * all.length);
      const value = all[freqIndex] ?? 0;

      // Apply some smoothing and minimum height
      mappedBars.push(Math.max(0.08, value));
    }

    setBars(mappedBars);
  }, [frequencyData, hasRealAudio, barCount, isActive]);

  // Fallback: animate bars with directional flow (left to right)
  // Enhanced for #16: Wave propagation effect - signal flows through pipeline
  useEffect(() => {
    // Skip fallback animation if we have real audio
    if (hasRealAudio) return;

    if (!isActive) {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
      return;
    }

    const animate = (timestamp: number) => {
      if (timestamp - lastUpdateRef.current > 50) { // Faster updates for smoother flow
        setBars(prev => prev.map((_, i) => {
          // Phase decreases left to right, creating wave flowing rightward
          // The negative sign makes the wave appear to travel from left to right
          const flowPhase = (timestamp / 400 - i * 0.15) % (Math.PI * 2);

          // Primary wave (slower, larger amplitude)
          const primaryWave = Math.sin(flowPhase) * 0.35 + 0.5;

          // Secondary harmonic (faster, smaller - adds texture)
          const secondaryWave = Math.sin(flowPhase * 2.5 + i * 0.1) * 0.1;

          // Small random noise for organic feel
          const noise = Math.random() * 0.08;

          // Combine waves with slight position-based bias (higher energy toward center)
          const centerBias = 1 - Math.abs(i / prev.length - 0.5) * 0.3;

          return Math.max(0.12, Math.min(1, (primaryWave + secondaryWave + noise) * centerBias));
        }));
        lastUpdateRef.current = timestamp;
      }
      animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [isActive, hasRealAudio]);

  if (orientation === "vertical") {
    return (
      <div className="relative h-full w-full flex items-center justify-center">
        {/* Waveform container - vertical */}
        <div
          className="flex flex-col items-center justify-center gap-[2px] w-16 h-[300px]"
          style={{
            background: "linear-gradient(90deg, transparent 0%, rgba(184, 115, 51, 0.05) 50%, transparent 100%)",
          }}
        >
          {bars.map((height, i) => (
            <div
              key={i}
              className="h-[3px] rounded-full transition-all duration-100"
              style={{
                width: `${height * 100}%`,
                backgroundColor: `rgba(184, 115, 51, ${0.4 + height * 0.6})`,
                boxShadow: height > 0.7 ? "0 0 4px var(--copper-glow)" : "none",
              }}
            />
          ))}
        </div>
      </div>
    );
  }

  // Horizontal orientation (default)
  return (
    <div className="relative py-4">
      {/* Audio indicator */}
      {showAudioIndicator && (
        <div className="absolute -top-1 left-1/2 -translate-x-1/2 flex items-center gap-1 text-xs">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              hasRealAudio ? "bg-[var(--status-live)]" : "bg-[var(--copper-dark)]"
            }`}
            style={hasRealAudio ? { animation: "status-pulse 1s ease-in-out infinite" } : undefined}
          />
          <span className="text-[var(--text-muted)] text-xs uppercase tracking-wider">
            {hasRealAudio ? "LIVE" : "SIM"}
          </span>
        </div>
      )}

      {/* Copper connector lines */}
      <div className="absolute left-0 top-1/2 w-8 h-[2px] bg-gradient-to-r from-[var(--copper)] to-transparent" />
      <div className="absolute right-0 top-1/2 w-8 h-[2px] bg-gradient-to-l from-[var(--copper)] to-transparent" />

      {/* Decorative copper circles */}
      <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full border-2 border-[var(--copper)] bg-[var(--bg-primary)]">
        <div className="absolute inset-1 rounded-full bg-[var(--copper-dark)]" />
      </div>
      <div className="absolute -right-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full border-2 border-[var(--copper)] bg-[var(--bg-primary)]">
        <div className="absolute inset-1 rounded-full bg-[var(--copper-dark)]" />
      </div>

      {/* Waveform container */}
      <div
        className="flex items-center justify-center gap-[2px] h-16 mx-8 px-4 rounded"
        style={{
          background: "linear-gradient(180deg, transparent 0%, rgba(184, 115, 51, 0.05) 50%, transparent 100%)",
        }}
      >
        {bars.map((height, i) => (
          <div
            key={i}
            className="w-[3px] rounded-full transition-all duration-75"
            style={{
              height: `${height * 100}%`,
              backgroundColor: `rgba(184, 115, 51, ${0.35 + height * 0.65})`,
              // Enhanced glow at different thresholds (#16)
              boxShadow: height > 0.8
                ? "0 0 8px var(--copper), 0 0 16px var(--copper-glow)"
                : height > 0.6
                  ? "0 0 4px var(--copper-glow)"
                  : "none",
            }}
          />
        ))}
      </div>

      {/* Center line */}
      <div
        className="absolute left-12 right-12 top-1/2 h-[1px] -z-10"
        style={{
          background: "linear-gradient(90deg, var(--copper-border), var(--copper-glow), var(--copper-border))",
        }}
      />
    </div>
  );
}
