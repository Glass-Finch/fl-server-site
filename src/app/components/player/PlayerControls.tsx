/**
 * PlayerControls Component
 *
 * Skip, play/pause, shuffle, and repeat buttons for Spotify player.
 * Extracted from SpotifyPlayer.tsx.
 */

"use client";

export type RepeatMode = "off" | "context" | "track";

export interface PlayerControlsProps {
  isPlaying: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  onSkipPrevious: () => void;
  onTogglePlay: () => void;
  onSkipNext: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
}

export default function PlayerControls({
  isPlaying,
  shuffle,
  repeatMode,
  onSkipPrevious,
  onTogglePlay,
  onSkipNext,
  onToggleShuffle,
  onCycleRepeat,
}: PlayerControlsProps) {
  return (
    <div className="flex items-center justify-center gap-4">
      {/* Skip previous */}
      <button
        onClick={onSkipPrevious}
        className="p-2 text-[var(--text-muted)] hover:text-[var(--copper)] transition-colors"
        title="Previous"
        aria-label="Previous track"
      >
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
          <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
        </svg>
      </button>

      {/* Play/Pause */}
      <button
        onClick={onTogglePlay}
        className="p-3 bg-[var(--copper)] hover:bg-[var(--copper-light)] rounded-full text-[var(--bg-primary)] transition-colors"
        title={isPlaying ? "Pause" : "Play"}
        aria-label={isPlaying ? "Pause" : "Play"}
      >
        {isPlaying ? (
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
            <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
          </svg>
        ) : (
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
            <path d="M8 5v14l11-7z" />
          </svg>
        )}
      </button>

      {/* Skip next */}
      <button
        onClick={onSkipNext}
        className="p-2 text-[var(--text-muted)] hover:text-[var(--copper)] transition-colors"
        title="Next"
        aria-label="Next track"
      >
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
          <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
        </svg>
      </button>

      {/* Shuffle button */}
      <button
        onClick={onToggleShuffle}
        className={`p-2 transition-colors ${
          shuffle ? "text-[var(--copper)]" : "text-[var(--text-muted)] hover:text-[var(--copper)]"
        }`}
        title={shuffle ? "Shuffle on" : "Shuffle off"}
        aria-label={shuffle ? "Disable shuffle" : "Enable shuffle"}
      >
        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
          <path d="M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z" />
        </svg>
      </button>

      {/* Repeat button */}
      <button
        onClick={onCycleRepeat}
        className={`p-2 transition-colors relative ${
          repeatMode !== "off"
            ? "text-[var(--copper)]"
            : "text-[var(--text-muted)] hover:text-[var(--copper)]"
        }`}
        title={`Repeat: ${repeatMode}`}
        aria-label={`Repeat mode: ${repeatMode}`}
      >
        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
          <path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z" />
        </svg>
        {repeatMode === "track" && (
          <span className="absolute -top-0.5 -right-0.5 text-[8px] font-bold text-[var(--copper)]">
            1
          </span>
        )}
      </button>
    </div>
  );
}
