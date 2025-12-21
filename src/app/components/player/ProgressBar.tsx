/**
 * ProgressBar Component
 *
 * Seek bar with time display for Spotify player.
 * Extracted from SpotifyPlayer.tsx.
 */

"use client";

export interface ProgressBarProps {
  position: number;
  duration: number;
  onSeek: (position: number) => void;
}

function formatTime(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) {
    return "0:00";
  }
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
}

export default function ProgressBar({ position, duration, onSeek }: ProgressBarProps) {
  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newPosition = parseInt(e.target.value, 10);
    onSeek(newPosition);
  };

  const progressPercent = duration > 0 ? (position / duration) * 100 : 0;

  return (
    <div className="px-4 pb-3">
      <div className="flex items-center gap-2">
        <span className="text-xs text-[var(--text-muted)] tabular-nums w-10 text-right">
          {formatTime(position)}
        </span>

        <input
          type="range"
          min={0}
          max={duration || 100}
          value={position}
          onChange={handleSeek}
          aria-label="Seek position"
          className="flex-1 h-1 appearance-none bg-[var(--bg-elevated)] rounded-full cursor-pointer
            [&::-webkit-slider-thumb]:appearance-none
            [&::-webkit-slider-thumb]:w-3
            [&::-webkit-slider-thumb]:h-3
            [&::-webkit-slider-thumb]:rounded-full
            [&::-webkit-slider-thumb]:bg-[var(--copper)]
            [&::-webkit-slider-thumb]:cursor-pointer
            [&::-webkit-slider-thumb]:hover:bg-[var(--copper-light)]
            [&::-moz-range-thumb]:w-3
            [&::-moz-range-thumb]:h-3
            [&::-moz-range-thumb]:rounded-full
            [&::-moz-range-thumb]:bg-[var(--copper)]
            [&::-moz-range-thumb]:border-0
            [&::-moz-range-thumb]:cursor-pointer"
          style={{
            background: `linear-gradient(to right, var(--copper) 0%, var(--copper) ${progressPercent}%, var(--bg-elevated) ${progressPercent}%, var(--bg-elevated) 100%)`,
          }}
        />

        <span className="text-xs text-[var(--text-muted)] tabular-nums w-10">
          {formatTime(duration)}
        </span>
      </div>
    </div>
  );
}

export { formatTime };
