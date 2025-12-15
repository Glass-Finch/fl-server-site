"use client";

import { useEffect, useRef } from "react";
import type { FrequencyBands } from "../../hooks/useAudioAnalyser";
import {
  COPPER_RGB,
  BREATHING_CYCLE_MS,
  WAVEFORM_LERP_FACTOR,
  WAVEFORM_MIN_AMPLITUDE,
  WAVEFORM_AMPLITUDE_MULTIPLIER,
  WAVEFORM_BASE_PHASE_SPEED,
  WAVEFORM_PHASE_INTENSITY_FACTOR,
  WAVEFORM_BREATH_MIN,
  WAVEFORM_BREATH_RANGE,
  WAVEFORM_LAYERS,
  WAVEFORM_GLOW_MIN,
  WAVEFORM_GLOW_MULTIPLIER,
  WAVEFORM_STROKE_OPACITY_BASE,
  WAVEFORM_STROKE_OPACITY_BOOST,
} from "@/lib/constants";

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
  const isVisibleRef = useRef(true);

  // Smooth transition refs for lerp interpolation
  const targetIntensityRef = useRef(0.1);
  const currentIntensityRef = useRef(0.1);
  const targetBassRef = useRef(0.1);
  const currentBassRef = useRef(0.1);
  // Lerp phase speed to prevent jitter (Issue #95)
  const targetPhaseSpeedRef = useRef(WAVEFORM_BASE_PHASE_SPEED);
  const currentPhaseSpeedRef = useRef(WAVEFORM_BASE_PHASE_SPEED);

  // Issue #112: Pause animation when tab is hidden to save CPU
  useEffect(() => {
    const handleVisibilityChange = () => {
      isVisibleRef.current = !document.hidden;
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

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
      // Skip rendering when tab is hidden (Issue #112)
      if (!isVisibleRef.current) {
        animationRef.current = requestAnimationFrame(draw);
        return;
      }

      const dpr = window.devicePixelRatio || 1;
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;
      const centerY = height / 2;

      // Target intensity from frequency data or idle breathing
      if (isPlaying && frequencyData && frequencyData.average > 0.01) {
        targetIntensityRef.current = frequencyData.average;
        targetBassRef.current = frequencyData.bassAverage ?? frequencyData.average;
      } else {
        // Idle: gentle breathing animation
        const breathPhase = (Date.now() % BREATHING_CYCLE_MS) / BREATHING_CYCLE_MS;
        const breathValue = WAVEFORM_BREATH_MIN + WAVEFORM_BREATH_RANGE * Math.sin(breathPhase * Math.PI * 2);
        targetIntensityRef.current = breathValue;
        targetBassRef.current = breathValue;
      }

      // Smooth lerp interpolation for transitions
      currentIntensityRef.current += (targetIntensityRef.current - currentIntensityRef.current) * WAVEFORM_LERP_FACTOR;
      currentBassRef.current += (targetBassRef.current - currentBassRef.current) * WAVEFORM_LERP_FACTOR;

      const intensity = currentIntensityRef.current;
      const bassIntensity = currentBassRef.current;

      // Amplitude: minimum + intensity-driven boost
      const amplitude = WAVEFORM_MIN_AMPLITUDE + (intensity + bassIntensity) * WAVEFORM_AMPLITUDE_MULTIPLIER;

      // Roll speed: base speed + intensity boost (lerped to prevent jitter - Issue #95)
      targetPhaseSpeedRef.current = WAVEFORM_BASE_PHASE_SPEED + intensity * WAVEFORM_PHASE_INTENSITY_FACTOR;
      currentPhaseSpeedRef.current += (targetPhaseSpeedRef.current - currentPhaseSpeedRef.current) * WAVEFORM_LERP_FACTOR;
      // Subtract phase for LEFT→RIGHT flow (Issue #95)
      phaseRef.current -= currentPhaseSpeedRef.current;

      // Clear and prepare canvas
      ctx.clearRect(0, 0, width, height);

      // Reset shadow before drawing (important for clean rendering)
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;

      ctx.beginPath();

      // Multi-layer sine waves for organic rolling effect
      for (let x = 0; x <= width; x += 2) {
        // Combine wave layers from config
        let combinedWave = 0;
        let totalAmplitude = 0;
        for (const layer of WAVEFORM_LAYERS) {
          combinedWave += Math.sin(x * layer.frequency + phaseRef.current * layer.phaseMultiplier) * layer.amplitude;
          totalAmplitude += layer.amplitude;
        }

        // Normalize and apply amplitude
        const y = centerY + amplitude * combinedWave / totalAmplitude;

        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      // Copper glow effect - intensity-driven
      ctx.shadowColor = `rgba(${COPPER_RGB}, 0.6)`;
      ctx.shadowBlur = WAVEFORM_GLOW_MIN + intensity * WAVEFORM_GLOW_MULTIPLIER;

      // Copper stroke with dynamic opacity
      ctx.strokeStyle = `rgba(${COPPER_RGB}, ${WAVEFORM_STROKE_OPACITY_BASE + intensity * WAVEFORM_STROKE_OPACITY_BOOST})`;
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
