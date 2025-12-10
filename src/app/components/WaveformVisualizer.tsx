"use client";

import { useEffect, useState, useRef } from "react";

interface WaveformVisualizerProps {
  barCount?: number;
  isActive?: boolean;
  orientation?: "horizontal" | "vertical";
}

export default function WaveformVisualizer({
  barCount = 48,
  isActive = true,
  orientation = "horizontal"
}: WaveformVisualizerProps) {
  const [bars, setBars] = useState<number[]>([]);
  const animationRef = useRef<number | null>(null);
  const lastUpdateRef = useRef<number>(0);

  // Initialize bars with random heights
  useEffect(() => {
    setBars(Array.from({ length: barCount }, () => Math.random()));
  }, [barCount]);

  // Animate bars
  useEffect(() => {
    if (!isActive) {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
      return;
    }

    const animate = (timestamp: number) => {
      if (timestamp - lastUpdateRef.current > 80) {
        setBars(prev => prev.map((_, i) => {
          const phase = (timestamp / 1000 + i * 0.15) % (Math.PI * 2);
          const wave = Math.sin(phase) * 0.3 + 0.5;
          const noise = Math.random() * 0.2;
          return Math.max(0.15, Math.min(1, wave + noise));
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
  }, [isActive]);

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
            className="w-[3px] rounded-full transition-all duration-100"
            style={{
              height: `${height * 100}%`,
              backgroundColor: `rgba(184, 115, 51, ${0.4 + height * 0.6})`,
              boxShadow: height > 0.7 ? "0 0 4px var(--copper-glow)" : "none",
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
