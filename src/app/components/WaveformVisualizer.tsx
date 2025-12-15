"use client";

import { useEffect, useRef } from "react";
import type { FrequencyBands } from "../../hooks/useAudioAnalyser";
import { COPPER_RGB, BREATHING_CYCLE_MS } from "@/lib/constants";

interface WaveformVisualizerProps {
  frequencyData?: FrequencyBands | null;
  isTransitioning?: boolean;
  isPlaying?: boolean;
}

/**
 * Rolling waveform visualizer using HTML5 Canvas
 *
 * Draws a continuous multi-layer sine wave that:
 * - Rolls horizontally from left to right
 * - Amplitude responds to audio intensity (via ReccoBeats data)
 * - Glow effect intensifies with beat
 * - Smooth transitions between play/pause states
 *
 * Issue #16: Enhance waveform with directional flow animation
 */
export default function WaveformVisualizer({
  frequencyData = null,
  isTransitioning = false,
  isPlaying = true,
}: WaveformVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef(0);
  const animationRef = useRef<number>(0);

  // Smooth transition refs for lerp interpolation
  const targetIntensityRef = useRef(0.2);
  const currentIntensityRef = useRef(0.2);
  const targetBassRef = useRef(0.2);
  const currentBassRef = useRef(0.2);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Handle canvas sizing with devicePixelRatio for sharp rendering
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      // Reset transform before scaling to prevent accumulation
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(dpr, dpr);
    };
    resize();
    window.addEventListener("resize", resize);

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;
      const centerY = height / 2;

      // Target intensity from frequency data or idle breathing
      if (isPlaying && frequencyData && frequencyData.average > 0.01) {
        targetIntensityRef.current = frequencyData.average;
        targetBassRef.current = frequencyData.bassAverage ?? frequencyData.average;
      } else {
        // Idle: gentle breathing (0.1-0.25 range)
        const breathPhase = (Date.now() % BREATHING_CYCLE_MS) / BREATHING_CYCLE_MS;
        const breathValue = 0.15 + 0.1 * Math.sin(breathPhase * Math.PI * 2);
        targetIntensityRef.current = breathValue;
        targetBassRef.current = breathValue;
      }

      // Smooth lerp interpolation for transitions (~500ms to settle)
      const lerp = 0.08;
      currentIntensityRef.current += (targetIntensityRef.current - currentIntensityRef.current) * lerp;
      currentBassRef.current += (targetBassRef.current - currentBassRef.current) * lerp;

      const intensity = currentIntensityRef.current;
      const bassIntensity = currentBassRef.current;

      // Amplitude: 5px minimum, up to 25px on beat
      const amplitude = 5 + (intensity + bassIntensity) * 20;

      // Roll speed: base speed + intensity boost
      phaseRef.current += 0.03 + intensity * 0.05;

      // Clear and prepare canvas
      ctx.clearRect(0, 0, width, height);

      // Reset shadow before drawing (important for clean rendering)
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;

      ctx.beginPath();

      // Multi-layer sine waves for organic rolling effect
      for (let x = 0; x <= width; x += 2) {
        const wave1 = Math.sin(x * 0.04 + phaseRef.current);
        const wave2 = Math.sin(x * 0.025 + phaseRef.current * 1.3) * 0.6;
        const wave3 = Math.sin(x * 0.015 + phaseRef.current * 0.8) * 0.3;

        // Combine waves and normalize
        const y = centerY + amplitude * (wave1 + wave2 + wave3) / 1.9;

        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      // Copper glow effect - intensity-driven
      ctx.shadowColor = `rgba(${COPPER_RGB}, 0.6)`;
      ctx.shadowBlur = 4 + intensity * 12; // 4-16px blur

      // Copper stroke with dynamic opacity
      ctx.strokeStyle = `rgba(${COPPER_RGB}, ${0.7 + intensity * 0.3})`;
      ctx.lineWidth = 1;
      ctx.stroke();

      animationRef.current = requestAnimationFrame(draw);
    };

    draw();

    return () => {
      window.removeEventListener("resize", resize);
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [frequencyData, isPlaying]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full transition-opacity duration-150"
      style={{ opacity: isTransitioning ? 0.2 : 1 }}
    />
  );
}
